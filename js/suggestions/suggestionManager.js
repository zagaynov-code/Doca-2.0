import { editorArea } from '../domElements.js';
import {
    getActiveDocId,
    setSuggestEditMode,
    getSuggestEditMode,
    getSuggestionById,
    updateDocumentInState,
    setLastFormattingSuggestion,
    clearLastFormattingSuggestion,
    CURRENT_USER_ID,
    CURRENT_USER_NAME,
    getSuggestionsForDoc,
    getActiveListSuggestionId,
    setActiveListSuggestionId,
    getDocumentById,
    getActiveComposingSuggestionId,
    setActiveComposingSuggestionId
} from '../state.js';
import * as supabaseClient from '../supabaseClient.js';
import { showNotification, calculateOffsets, focusAtStart, focusAtEnd } from '../utils.js';
import { getEditableContentElement, getBlockParentContainer, updatePlaceholderVisibility } from '../blockUtils.js';
import { changeBlockType } from '../blockFormatter.js';
import { NEW_PARAGRAPH_SUGGESTION_MARKER, BLOCK_FORMAT_PLACEHOLDER_TEXT } from '../config.js';
import { getBlockDataRecursive } from '../eventHandlers/dragAndDropHandler.js';
import { renderSuggestionThread, deleteSuggestionThread, updateSuggestionIndicator, updateSuggestionThreadContent } from './suggestionUI.js';
import { unwrapSuggestionSpan } from './suggestionDOM.js';
import { createBlockElement } from '../blockFactory.js';
import { updateListAttributes } from '../listManager.js';

let isContinuingList = false;

function isEffectivelyOnlySpaces(htmlString) {
    if (typeof htmlString !== 'string' || htmlString.length === 0) {
        return false;
    }
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = htmlString;
    const textContent = tempDiv.textContent;
    return textContent.length > 0 && textContent.trim() === '';
}

export async function finalizeCurrentSuggestion() {
    if (isContinuingList) {
        return;
    }
    const suggestionId = getActiveComposingSuggestionId();
    if (!suggestionId) return;

    setActiveComposingSuggestionId(null);
    const suggestion = getSuggestionById(suggestionId);

    if (suggestion) {
        const docId = suggestion.docId;
        const doc = getDocumentById(docId);
        if (!doc) return;

        const updatedSuggestions = JSON.parse(JSON.stringify(doc.suggestions || []));
        const suggestionInArray = updatedSuggestions.find(s => s.id === suggestionId);
        if (!suggestionInArray) return;

        const blockElement = editorArea.querySelector(`.editor-block[data-block-id="${suggestion.blockId}"]`);
        const addedSpan = blockElement?.querySelector(`span.suggestion-added[data-suggestion-id="${suggestion.id}"]`);

        if (addedSpan) {
            suggestionInArray.suggestedText = addedSpan.innerHTML;
        }

        const isOriginalEmpty = !suggestionInArray.originalText || isEffectivelyOnlySpaces(suggestionInArray.originalText);
        const isSuggestedEmpty = !suggestionInArray.suggestedText || isEffectivelyOnlySpaces(suggestionInArray.suggestedText) || suggestionInArray.suggestedText === '\u200B';

        if (isOriginalEmpty && isSuggestedEmpty) {
            if (blockElement) {
                addedSpan?.remove();
            }
            const finalSuggestions = updatedSuggestions.filter(s => s.id !== suggestionId);
            const success = await supabaseClient.updateDocument(docId, { suggestions: finalSuggestions });
            if (success) {
                updateDocumentInState(docId, { suggestions: finalSuggestions });
                deleteSuggestionThread(suggestionId);
                updateSuggestionIndicator(suggestion.blockId);
            }
        } else {
            suggestionInArray.status = 'pending';
            suggestionInArray.timestamp = Date.now();
            const success = await supabaseClient.updateDocument(docId, { suggestions: updatedSuggestions });
            if (success) {
                updateDocumentInState(docId, { suggestions: updatedSuggestions });
                renderSuggestionThread(getSuggestionById(suggestion.id));
            }
        }
    }
}

export function toggleSuggestEditMode() {
    const currentMode = getSuggestEditMode();
    setSuggestEditMode(!currentMode);

    if (!getSuggestEditMode()) {
        finalizeCurrentSuggestion();
    }
    return getSuggestEditMode();
}

export async function recordSuggestion(blockId, originalTextHtml, suggestedTextContent, range, metadata = {}) {
    if (!getSuggestEditMode()) return null;
    const currentDocId = getActiveDocId();
    const doc = getDocumentById(currentDocId);
    if (!doc) return null;

    const activeSuggestionId = getActiveComposingSuggestionId();
    if (activeSuggestionId) {
        const activeSuggestion = getSuggestionById(activeSuggestionId);
        const selection = window.getSelection();
        const currentRange = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;

        if (activeSuggestion && activeSuggestion.blockId === blockId && originalTextHtml === "" && currentRange && currentRange.collapsed) {
            const activeSpan = editorArea.querySelector(`.suggestion-added[data-suggestion-id="${activeSuggestionId}"]`);
            if (activeSpan && activeSpan.contains(currentRange.startContainer)) {
                
                const textNode = document.createTextNode(suggestedTextContent);
                currentRange.insertNode(textNode);
                currentRange.setStartAfter(textNode);
                currentRange.collapse(true);
                selection.removeAllRanges();
                selection.addRange(currentRange);

                const newContent = activeSpan.innerHTML;
                const updatedSuggestions = doc.suggestions.map(s => s.id === activeSuggestionId ? { ...s, suggestedText: newContent } : s);
                
                const success = await supabaseClient.updateDocument(currentDocId, { suggestions: updatedSuggestions });
                if (success) {
                    updateDocumentInState(currentDocId, { suggestions: updatedSuggestions });
                    updateSuggestionThreadContent({ ...activeSuggestion, suggestedText: newContent });
                }

                return { suggestionData: getSuggestionById(activeSuggestionId), createdSpan: activeSpan };
            }
        }
    }

    await finalizeCurrentSuggestion();

    const isFormatting = metadata?.type === 'format';
    if (!isFormatting) clearLastFormattingSuggestion();

    const blockElement = editorArea.querySelector(`.editor-block[data-block-id="${blockId}"]`);
    if (!blockElement) return null;

    let offsets = { startOffset: -1, endOffset: -1 };
    if (range) {
        offsets = calculateOffsets(range, blockElement);
    }

    const suggestionId = `s${Date.now()}`;
    const suggestionData = {
        id: suggestionId,
        blockId: blockId,
        originalText: originalTextHtml,
        suggestedText: suggestedTextContent,
        author: CURRENT_USER_NAME,
        userId: CURRENT_USER_ID,
        timestamp: Date.now(),
        status: 'composing',
        replies: [],
        reactions: [],
        metadata: metadata || {},
        startOffset: offsets.startOffset,
        endOffset: offsets.endOffset
    };

    const updatedSuggestions = [...(doc.suggestions || []), suggestionData];
    const success = await supabaseClient.updateDocument(currentDocId, { suggestions: updatedSuggestions });

    if (success) {
        updateDocumentInState(currentDocId, { suggestions: updatedSuggestions });
        const selection = window.getSelection();
        
        if (range && !range.collapsed) {
            range.deleteContents();
        }

        let createdSpan = null;
        if (originalTextHtml) {
            const delSpan = document.createElement('span');
            delSpan.className = 'suggestion-deleted';
            delSpan.dataset.suggestionId = suggestionId;
            delSpan.innerHTML = originalTextHtml;
            range.insertNode(delSpan);
        }

        if (suggestedTextContent) {
            const addSpan = document.createElement('span');
            addSpan.className = 'suggestion-added';
            addSpan.dataset.suggestionId = suggestionId;
            addSpan.innerHTML = suggestedTextContent;
            range.insertNode(addSpan);
            range.selectNodeContents(addSpan);
            range.collapse(false);
            createdSpan = addSpan;
        }

        if (selection && range) {
            selection.removeAllRanges();
            selection.addRange(range);
        }

        if (isFormatting) {
            setLastFormattingSuggestion(suggestionId, blockId, range.cloneRange(), metadata.formatName);
        }

        renderSuggestionThread(suggestionData);
        updateSuggestionIndicator(blockId);
        setActiveComposingSuggestionId(suggestionId);
        return { suggestionData, createdSpan };
    }
    return null;
}

export async function continueListSuggestion(currentBlock) {
    const activeListSuggestionId = getActiveListSuggestionId();
    if (!activeListSuggestionId) return false;

    const activeSuggestion = getSuggestionById(activeListSuggestionId);
    if (!activeSuggestion || !activeSuggestion.metadata.isListContinuation) {
        return false;
    }

    const docId = activeSuggestion.docId;
    const doc = getDocumentById(docId);
    if (!doc) return false;

    const updatedSuggestions = JSON.parse(JSON.stringify(doc.suggestions));
    const suggestionToUpdate = updatedSuggestions.find(s => s.id === activeListSuggestionId);
    if (!suggestionToUpdate) return false;

    const contentEl = getEditableContentElement(currentBlock);
    const newListItemHtml = contentEl ? contentEl.innerHTML : '';

    const currentAdditions = [...(suggestionToUpdate.suggestedAdditions || [])];
    if (currentAdditions.length > 0) {
        currentAdditions[currentAdditions.length - 1] = newListItemHtml;
    } else {
        suggestionToUpdate.suggestedText = newListItemHtml;
    }
    
    const newBlockData = {
        type: currentBlock.dataset.blockType,
        html: '',
        listType: currentBlock.dataset.listType,
        indentLevel: parseInt(currentBlock.dataset.indentLevel || '0', 10),
        inQuote: currentBlock.hasAttribute('data-in-quote'),
        checked: currentBlock.dataset.blockType === 'todo' ? false : undefined
    };

    const newBlockElement = createBlockElement(newBlockData);
    const parentContainer = getBlockParentContainer(currentBlock);
    parentContainer.insertBefore(newBlockElement, currentBlock.nextSibling);

    suggestionToUpdate.suggestedAdditions = [...currentAdditions, ''];
    suggestionToUpdate.timestamp = Date.now();
    suggestionToUpdate.metadata.lastAdditionBlockId = currentBlock.dataset.blockId;

    const success = await supabaseClient.updateDocument(docId, { suggestions: updatedSuggestions });
    if (success) {
        updateDocumentInState(docId, { suggestions: updatedSuggestions });
        updatePlaceholderVisibility(currentBlock);
        updatePlaceholderVisibility(newBlockElement);

        const newContentEditable = getEditableContentElement(newBlockElement);
        if (newContentEditable) {
            isContinuingList = true;
            focusAtStart(newContentEditable);
            requestAnimationFrame(() => { isContinuingList = false; });
        }
        
        renderSuggestionThread(getSuggestionById(activeListSuggestionId));
        updateListAttributes();
        return true;
    }
    return false;
}

export async function acceptSuggestion(suggestionId) {
    await finalizeCurrentSuggestion();
    const suggestion = getSuggestionById(suggestionId);
    if (!suggestion || suggestion.status !== 'pending') return;

    const docId = suggestion.docId;
    const doc = getDocumentById(docId);
    if (!doc) return;

    const blockElement = editorArea.querySelector(`.editor-block[data-block-id="${suggestion.blockId}"]`);
    if (!blockElement) { return; }
    blockElement.classList.remove('suggested-new-block-format');
    let contentEditable = getEditableContentElement(blockElement);
    if (!contentEditable) {
        return;
    }

    const addedSpan = contentEditable.querySelector(`span.suggestion-added[data-suggestion-id="${suggestionId}"]`);
    const deletedSpan = contentEditable.querySelector(`span.suggestion-deleted[data-suggestion-id="${suggestionId}"]`);

    if (deletedSpan) deletedSpan.remove();
    if (addedSpan) unwrapSuggestionSpan(addedSpan);

    if (contentEditable.normalize) contentEditable.normalize();
    
    const updatedSuggestions = doc.suggestions.map(s => s.id === suggestionId ? { ...s, status: 'accepted' } : s);
    const updatedContent = { blocks: saveBlocksRecursive(editorArea) };

    const success = await supabaseClient.updateDocument(docId, { 
        suggestions: updatedSuggestions,
        content: updatedContent
    });

    if (success) {
        updateDocumentInState(docId, { suggestions: updatedSuggestions, content: updatedContent });
        deleteSuggestionThread(suggestionId);
        updateSuggestionIndicator(suggestion.blockId);
        showNotification("Правка принята", "Icons/check.svg");
    }
}

export async function rejectSuggestion(suggestionId) {
    await finalizeCurrentSuggestion();
    const suggestion = getSuggestionById(suggestionId);
    if (!suggestion || (suggestion.status !== 'pending' && suggestion.status !== 'composing')) return;
    
    const docId = suggestion.docId;
    const doc = getDocumentById(docId);
    if (!doc) return;

    const blockElement = editorArea.querySelector(`.editor-block[data-block-id="${suggestion.blockId}"]`);
    if (!blockElement) return;
    blockElement.classList.remove('suggested-new-block-format');
    let contentEditable = getEditableContentElement(blockElement);
    if (!contentEditable) return;

    const addedSpan = contentEditable.querySelector(`span.suggestion-added[data-suggestion-id="${suggestionId}"]`);
    const deletedSpan = contentEditable.querySelector(`span.suggestion-deleted[data-suggestion-id="${suggestionId}"]`);

    if (addedSpan) addedSpan.remove();
    if (deletedSpan) unwrapSuggestionSpan(deletedSpan);
    
    if (contentEditable.normalize) contentEditable.normalize();
    
    const updatedSuggestions = doc.suggestions.filter(s => s.id !== suggestionId);
    const updatedContent = { blocks: saveBlocksRecursive(editorArea) };

    const success = await supabaseClient.updateDocument(docId, { 
        suggestions: updatedSuggestions,
        content: updatedContent
    });

    if (success) {
        updateDocumentInState(docId, { suggestions: updatedSuggestions, content: updatedContent });
        deleteSuggestionThread(suggestionId);
        updateSuggestionIndicator(suggestion.blockId);
        if (suggestion.status === 'pending') {
            showNotification("Правка отклонена", "Icons/cancel-circle.svg");
        }
    }
}