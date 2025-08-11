import {
    getSuggestionsForDoc,
    getSuggestionById,
    getActiveDocId,
    getSuggestEditMode,
    getActiveListSuggestionId,
    getDocumentById,
    updateDocumentInState,
    getActiveComposingSuggestionId,
    setActiveComposingSuggestionId
} from '../state.js';
import * as supabaseClient from '../supabaseClient.js';
import {
    getEditableContentElement,
    isBlockContentEmpty,
    isCursorAtStartOfContent,
    updatePlaceholderVisibility,
    getBlockParentContainer
} from '../blockUtils.js';
import {
    recordSuggestion,
    finalizeCurrentSuggestion,
    rejectSuggestion,
    continueListSuggestion
} from '../suggestions/suggestionManager.js';
import {
    renderSuggestionThread,
    deleteSuggestionThread,
    updateSuggestionIndicator,
    getFloatingSuggestionsContainer,
    updateSuggestionThreadContent
} from '../suggestions/suggestionUI.js';
import {
    debouncedSave
} from '../documentManager.js';
import { editorArea } from '../domElements.js';
import { showMenu as showSlashMenu, isMenuActive, handleMenuKeyDown } from '../slashMenuController.js';
import { getSelectedHtml, focusAtStart, focusAtEnd } from '../utils.js';
import { unwrapSuggestionSpan } from '../suggestions/suggestionDOM.js';
import { createBlockElement } from '../blockFactory.js';
import { updateListAttributes } from '../listManager.js';

const SUGGESTION_ADDED_CLASS = 'suggestion-added';

function isEffectivelyOnlySpaces(htmlString) {
    if (typeof htmlString !== 'string' || htmlString.length === 0) {
        return false;
    }
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = htmlString;
    const textContent = tempDiv.textContent;
    return textContent.length > 0 && textContent.trim() === '';
}

export async function handleSuggestionKeyDown(e, currentBlock, blockId, range) {
    if (isMenuActive()) {
        if (handleMenuKeyDown(e)) {
            return true;
        }
    }

    const currentDocId = getActiveDocId();
    const contentEditable = getEditableContentElement(currentBlock);
    const selection = window.getSelection();

    const parentSuggestionSpan = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? range.commonAncestorContainer.closest(`span.${SUGGESTION_ADDED_CLASS}`)
        : range.commonAncestorContainer.parentElement?.closest(`span.${SUGGESTION_ADDED_CLASS}`);

    const activeSuggestionId = getActiveComposingSuggestionId();

    if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || e.key === 'PageUp' || e.key === 'PageDown' || e.key === 'Escape') {
        const cursorIsInsideActiveSuggestion = parentSuggestionSpan && parentSuggestionSpan.dataset.suggestionId === activeSuggestionId;
        if (!cursorIsInsideActiveSuggestion) {
            await finalizeCurrentSuggestion();
        }
        return false;
    }

    if (e.key === '/') {
        const blockType = currentBlock.dataset.blockType || 'p';
        const isInQuote = currentBlock.hasAttribute('data-in-quote') || blockType === 'quote';
        const isInsideContainer = currentBlock.parentElement?.matches('.callout-content-wrapper, .toggle-children-wrapper');
        const blockIsEmpty = isBlockContentEmpty(contentEditable);
        const cursorIsAtStart = range ? isCursorAtStartOfContent(range, contentEditable) : false;

        if (blockIsEmpty && blockType === 'p' && cursorIsAtStart && !isInQuote && !isInsideContainer) {
            e.preventDefault();
            await finalizeCurrentSuggestion();
            if (contentEditable) {
                contentEditable.textContent = 'Выберите блок';
                contentEditable.classList.add('is-slash-placeholder');
            }
            showSlashMenu(currentBlock);
            return true;
        }
    }

    if ((e.key.length === 1 || e.key === ' ') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        
        const textToInsert = e.key;
        let originalHtml = "";
        
        if (range && !range.collapsed) {
            originalHtml = getSelectedHtml(range);
        }

        await recordSuggestion(blockId, originalHtml, textToInsert, range.cloneRange());
        updatePlaceholderVisibility(currentBlock, true);
        return true;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();

        const blockType = currentBlock.dataset.blockType;
        if (['li', 'todo'].includes(blockType)) {
            if (await continueListSuggestion(currentBlock)) {
                return true;
            }
        }

        await finalizeCurrentSuggestion();

        const postRange = range.cloneRange();
        postRange.selectNodeContents(contentEditable);
        postRange.setStart(range.endContainer, range.endOffset);
        
        const contentAfterFragment = postRange.extractContents();
        const tempDiv = document.createElement('div');
        tempDiv.appendChild(contentAfterFragment);
        const contentForNewBlock = tempDiv.innerHTML;
        
        let newBlockType = 'p';
        if (blockType === 'li' || blockType === 'todo') {
            newBlockType = blockType;
        }

        const newBlockData = {
            type: newBlockType,
            html: contentForNewBlock,
            listType: newBlockType === 'li' ? currentBlock.dataset.listType : null,
            checked: newBlockType === 'todo' ? false : undefined,
            indentLevel: parseInt(currentBlock.dataset.indentLevel || '0', 10),
            inQuote: currentBlock.hasAttribute('data-in-quote')
        };
        
        const newBlockElement = createBlockElement(newBlockData);
        const parentContainer = getBlockParentContainer(currentBlock);
        parentContainer.insertBefore(newBlockElement, currentBlock.nextSibling);
        
        updatePlaceholderVisibility(currentBlock);
        updatePlaceholderVisibility(newBlockElement);
        
        const newContentEditable = getEditableContentElement(newBlockElement);
        if (newContentEditable) {
            focusAtStart(newContentEditable);
        }

        await debouncedSave();
        updateListAttributes();
        return true;
    }

    if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        
        if (!selection || selection.rangeCount === 0) return true;
        
        const currentRange = selection.getRangeAt(0);
        if (!currentRange) return true;

        if (e.key === 'Backspace' && currentRange.collapsed && isBlockContentEmpty(contentEditable) && isCursorAtStartOfContent(currentRange, contentEditable)) {
            const prevBlock = currentBlock.previousElementSibling?.closest('.editor-block');
            if (prevBlock) {
                const prevContentEditable = getEditableContentElement(prevBlock);
                if (prevContentEditable) {
                    currentBlock.remove();
                    focusAtEnd(prevContentEditable);
                    await debouncedSave();
                    updateListAttributes();
                    return true;
                }
            }
        }
        
        if (parentSuggestionSpan && parentSuggestionSpan.contains(currentRange.commonAncestorContainer)) {
            const suggestionId = parentSuggestionSpan.dataset.suggestionId;
            setActiveComposingSuggestionId(suggestionId);

            if (currentRange.collapsed) {
                const direction = e.key === 'Backspace' ? 'backward' : 'forward';
                selection.modify('extend', direction, 'character');
            }
            
            selection.getRangeAt(0).deleteContents();
            
            const newContent = parentSuggestionSpan.innerHTML;

            if (isEffectivelyOnlySpaces(newContent) || newContent === "" || newContent === '\u200B') {
                const parent = parentSuggestionSpan.parentNode;
                const delSpan = parent.querySelector(`span.suggestion-deleted[data-suggestion-id="${suggestionId}"]`);
                if(delSpan) unwrapSuggestionSpan(delSpan);
                parentSuggestionSpan.remove();
                if (parent && parent.normalize) parent.normalize();
                deleteSuggestionThread(suggestionId);
                setActiveComposingSuggestionId(null);

                (async () => {
                    const suggestion = getSuggestionById(suggestionId);
                    if (!suggestion) return;
                    const doc = getDocumentById(suggestion.docId);
                    if (!doc) return;
                    const updatedSuggestions = doc.suggestions.filter(s => s.id !== suggestionId);
                    const success = await supabaseClient.updateDocument(doc.id, {suggestions: updatedSuggestions});
                    if(success) {
                        updateDocumentInState(doc.id, {suggestions: updatedSuggestions});
                    }
                })();

            } else {
                const tempSuggestionData = { ...getSuggestionById(suggestionId), suggestedText: newContent };
                updateSuggestionThreadContent(tempSuggestionData);

                (async () => {
                    const suggestion = getSuggestionById(suggestionId);
                    if (!suggestion) return;
                    const doc = getDocumentById(suggestion.docId);
                    if (!doc) return;
                    const updatedSuggestions = doc.suggestions.map(s => s.id === suggestionId ? {...s, suggestedText: newContent, status: 'composing'} : s);
                    const success = await supabaseClient.updateDocument(doc.id, {suggestions: updatedSuggestions});
                    if(success) {
                        updateDocumentInState(doc.id, {suggestions: updatedSuggestions});
                    }
                })();
            }
            updateSuggestionIndicator(blockId);
            updatePlaceholderVisibility(currentBlock);
            return true;
        }

        await finalizeCurrentSuggestion();

        let originalHtmlToDelete = '';
        const rangeForDeletion = currentRange.cloneRange();

        if (!rangeForDeletion.collapsed) {
            const selectedFragment = rangeForDeletion.extractContents();
            const tempDiv = document.createElement('div');
            tempDiv.appendChild(selectedFragment);
            originalHtmlToDelete = tempDiv.innerHTML;
        } else {
            const tempRange = rangeForDeletion.cloneRange();
            const direction = e.key === 'Backspace' ? 'backward' : 'forward';
            selection.modify('extend', direction, 'character');
            const extendedRange = selection.getRangeAt(0);
            if (!extendedRange.collapsed) {
                const charFragment = extendedRange.extractContents();
                const tempDiv = document.createElement('div');
                tempDiv.appendChild(charFragment);
                originalHtmlToDelete = tempDiv.innerHTML;
            }
            selection.removeAllRanges();
            selection.addRange(tempRange);
            selection.collapseToEnd();
        }
        
        const finalRangeForRecord = selection.getRangeAt(0).cloneRange();
        if (originalHtmlToDelete) {
            await recordSuggestion(blockId, originalHtmlToDelete, "", finalRangeForRecord);
        }
        
        updatePlaceholderVisibility(currentBlock);
        return true;
    }

    return false;
}

export function setupSuggestionRelatedGlobalListeners() {
    editorArea?.addEventListener('focusout', async (event) => {
        if (getSuggestEditMode() && getActiveComposingSuggestionId()) {
            const relatedTarget = event.relatedTarget;
            if (!relatedTarget || !editorArea.contains(relatedTarget) || !event.target.closest('.editor-block')?.contains(relatedTarget)) {
                 if (!relatedTarget?.closest('.suggestion-thread-wrapper') && !relatedTarget?.closest('.text-context-menu')) {
                     await finalizeCurrentSuggestion();
                }
            }
        }
    }, true);

    document.addEventListener('mousedown', async (event) => {
        if (getSuggestEditMode() && getActiveComposingSuggestionId()) {
            const suggestion = getSuggestionById(getActiveComposingSuggestionId());
            if (suggestion) {
                const activeBlockElement = editorArea?.querySelector(`.editor-block[data-block-id="${suggestion.blockId}"]`);
                if (activeBlockElement && !activeBlockElement.contains(event.target) &&
                    !event.target.closest('.suggestion-thread-wrapper') &&
                    !event.target.closest('.text-context-menu')) {
                    await finalizeCurrentSuggestion();
                }
            }
        }
    }, true);
}