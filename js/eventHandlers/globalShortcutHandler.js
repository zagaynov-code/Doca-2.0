import {
    getSelectedBlockIds,
    hasSelectedBlockId,
    clearSelectedBlockIds as clearSelectionStateData,
    setSelectionAnchorId,
    setSelectionFocusId,
    getActiveDocId,
    setSelectAllState,
    getSelectAllState,
    addSelectedBlockId,
    getLastUsedColor,
    getSuggestEditMode,
    getSuggestionById,
    clearLastFormattingSuggestion,
    getDocumentById,
    updateDocumentInState
} from '../state.js';
import * as supabaseClient from '../supabaseClient.js';
import {
    clearBlockSelection,
    updateSelectionVisuals,
    moveSelectedBlocks,
    getBlockIdsInOrder
} from '../selectionManager.js';
import {
    resetToParagraph
} from '../blockFormatter.js';
import {
    showMenu as showLinkMenu
} from '../linkMenuController.js';
import {
    startCommenting
} from '../commentController.js';
import {
    editorArea,
    currentDocTitleElement
} from '../domElements.js';
import {
    toggleClassForRange,
    isRangeAllClass,
    toggleTagForRange,
    isRangeAllTag,
    applyStyleToRange,
    processRangeNodesGeneric,
    normalizeBlocks,
    showTemporaryErrorHighlight,
    getSelectedHtml as getSelectedHtmlUtil,
    applyTagToRange,
    removeTagFromRange,
    removeClassFromRange,
    applyClassToRange,
    focusAtStart,
    focusAtEnd
} from '../utils.js';
import {
    debouncedSave,
    saveDocumentContent
} from '../documentManager.js';
import { recordSuggestion } from '../suggestions/suggestionManager.js';
import { createBlockElement } from '../blockFactory.js';
import { getEditableContentElement, getBlockElement, getToggleTitleElement, updatePlaceholderVisibility } from '../blockUtils.js';
import { updateListAttributes } from '../listManager.js';
import { updateAllQuoteConnections, updateQuoteConnection, updateQuoteConnectionsAround } from '../quoteManager.js';

let lastShortcutAction = null;
let lastActionRange = null;
const MARKER_ID_PREFIX = 'kb-marker-';

function performCopy() {
    const selection = window.getSelection();
    const selectedBlockIds = getSelectedBlockIds();

    if ((!selection || selection.isCollapsed) && selectedBlockIds.size === 0) {
        return;
    }

    let htmlToCopy = '';
    let textToCopy = '';

    if (selection && !selection.isCollapsed) {
        const range = selection.getRangeAt(0);
        const fragment = range.cloneContents();
        const tempDiv = document.createElement('div');
        tempDiv.appendChild(fragment);
        htmlToCopy = tempDiv.innerHTML;
        textToCopy = tempDiv.innerText;
    } else if (selectedBlockIds.size > 0) {
        const orderedIds = getBlockIdsInOrder(editorArea);
        const htmlParts = [];
        const textParts = [];
        let currentListType = null;

        orderedIds.forEach(id => {
            if (selectedBlockIds.has(id)) {
                const block = editorArea.querySelector(`.editor-block[data-block-id="${id}"]`);
                if (!block) return;

                const blockType = block.dataset.blockType || 'p';
                const listType = block.dataset.listType;
                let contentElement;
                let contentHTML = '';
                let contentText = '';

                if (blockType === 'image') {
                    const img = block.querySelector('img');
                    if (img) {
                        htmlParts.push(img.outerHTML);
                        textParts.push('[Image]');
                    }
                    if (currentListType) {
                        const oldTag = currentListType === 'ol' ? 'ol' : 'ul';
                        htmlParts.push(`</${oldTag}>`);
                        currentListType = null;
                    }
                    return;
                }
                
                if (blockType === 'toggle') {
                    contentElement = getToggleTitleElement(block);
                } else {
                    contentElement = getEditableContentElement(block);
                }

                if (contentElement) {
                    contentHTML = contentElement.innerHTML;
                    contentText = contentElement.textContent;
                }

                if (blockType === 'li') {
                    if (listType !== currentListType) {
                        if (currentListType) {
                            const oldTag = currentListType === 'ol' ? 'ol' : 'ul';
                            htmlParts.push(`</${oldTag}>`);
                        }
                        const newTag = listType === 'ol' ? 'ol' : 'ul';
                        htmlParts.push(`<${newTag}>`);
                        currentListType = listType;
                    }
                    htmlParts.push(`<li>${contentHTML}</li>`);
                } else {
                    if (currentListType) {
                        const tag = currentListType === 'ol' ? 'ol' : 'ul';
                        htmlParts.push(`</${tag}>`);
                        currentListType = null;
                    }

                    if (blockType.startsWith('h')) {
                        htmlParts.push(`<${blockType}>${contentHTML}</${blockType}>`);
                    } else if (blockType === 'quote') {
                        htmlParts.push(`<blockquote><p>${contentHTML}</p></blockquote>`);
                    } else {
                        htmlParts.push(`<p>${contentHTML}</p>`);
                    }
                }
                textParts.push(contentText);
            }
        });

        if (currentListType) {
            const tag = currentListType === 'ol' ? 'ol' : 'ul';
            htmlParts.push(`</${tag}>`);
        }

        htmlToCopy = htmlParts.join('');
        textToCopy = textParts.join('\n\n');
    }

    if (!textToCopy && !htmlToCopy) {
        return;
    }

    if (navigator.clipboard && navigator.clipboard.write) {
        const htmlBlob = new Blob([htmlToCopy], { type: 'text/html' });
        const textBlob = new Blob([textToCopy], { type: 'text/plain' });
        const clipboardItem = new ClipboardItem({
            'text/html': htmlBlob,
            'text/plain': textBlob
        });

        navigator.clipboard.write([clipboardItem]).catch(err => {
            console.error('Async copy failed, falling back to execCommand.', err);
            fallbackCopy(textToCopy);
        });
    } else {
        fallbackCopy(textToCopy);
    }
}


function fallbackCopy(text) {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.top = '-9999px';
    textArea.style.left = '-9999px';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try {
        document.execCommand('copy');
    } catch (err) {
        console.error('Fallback copy command failed', err);
    }
    document.body.removeChild(textArea);
}


function normalizeColorLocal(colorStr) {
    if (!colorStr || typeof colorStr !== 'string') return null;
    const lowerColor = colorStr.toLowerCase().trim();
    if (lowerColor === 'transparent' || lowerColor.startsWith('rgba(') && lowerColor.endsWith(', 0)')) return 'transparent';
    if (lowerColor === 'inherit') return 'inherit';
    const temp = document.createElement('div');
    temp.style.color = '#111';
    temp.style.color = lowerColor;
    temp.style.display = 'none';
    document.body.appendChild(temp);
    let computedColor = null;
    try { computedColor = window.getComputedStyle(temp).color; } catch(e) { }
    document.body.removeChild(temp);
    if (!computedColor || computedColor === 'rgba(0, 0, 0, 0)') {
        if (lowerColor === 'transparent' || (lowerColor.startsWith('rgba(') && lowerColor.endsWith(', 0)'))) return 'transparent';
        return null;
    }
    return computedColor;
}

function isDefaultColorOrHighlight(colorValue, type) {
    const normalizedValue = normalizeColorLocal(colorValue);
    if (!normalizedValue || normalizedValue === 'inherit') return true;
    if (normalizedValue === 'transparent') return true;
    if (type === 'text') {
        const defaultEditorColor = normalizeColorLocal(getComputedStyle(editorArea || document.body).color);
        const black = 'rgb(0, 0, 0)'; const darkGray = 'rgb(51, 51, 51)';
        return normalizedValue === defaultEditorColor || normalizedValue === black || normalizedValue === darkGray;
    } else {
        const white = 'rgb(255, 255, 255)';
        return normalizedValue === white || normalizedValue === 'rgba(0, 0, 0, 0)';
    }
}

function rangesAreEqual(range1, range2) {
    if (!range1 || !range2) return range1 === range2;
    return (
        range1.startContainer === range2.startContainer &&
        range1.startOffset === range2.startOffset &&
        range1.endContainer === range2.endContainer &&
        range1.endOffset === range2.endOffset &&
        range1.collapsed === range2.collapsed
    );
}

function getSelectedHtml(range) {
    if (!range || range.collapsed) return "";
    return getSelectedHtmlUtil(range);
}

async function applyOrRemoveLastColor() {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0 || !editorArea || !editorArea.contains(selection.anchorNode) || !editorArea.contains(selection.focusNode)) {
        return;
    }

    const lastColor = getLastUsedColor();
    let currentRange = null;
    let startMarkerId = null;
    let endMarkerId = null;
    let blocksToNormalize = new Set();
    let actionToPerform = null;

    try {
        currentRange = selection.getRangeAt(0).cloneRange();
        if (currentRange.collapsed) return;

        if (!rangesAreEqual(currentRange, lastActionRange)) {
            lastShortcutAction = null;
        }

        if (lastShortcutAction === 'apply') {
            actionToPerform = 'reset';
        } else {
            if (lastColor && lastColor.value && lastColor.type) {
                actionToPerform = 'apply';
            } else {
                 const startNodeCheck = currentRange.startContainer;
                 const elementToCheck = startNodeCheck.nodeType === Node.ELEMENT_NODE ? startNodeCheck : startNodeCheck.parentElement;
                 let needsResetCheck = false;
                 if (elementToCheck && editorArea.contains(elementToCheck)) {
                     const relevantElement = elementToCheck.closest('span[style], [contenteditable="true"]') || elementToCheck;
                     if (relevantElement) {
                         const computedStyle = window.getComputedStyle(relevantElement);
                         if (!isDefaultColorOrHighlight(computedStyle.color, 'text') || !isDefaultColorOrHighlight(computedStyle.backgroundColor, 'highlight')) {
                             needsResetCheck = true;
                         }
                     }
                 }
                 if (needsResetCheck) actionToPerform = 'reset'; else return;
            }
        }
    } catch (e) {
        lastActionRange = null; lastShortcutAction = null; return;
    }

    const isSuggestActive = getSuggestEditMode();
    const commonAncestorNode = currentRange.commonAncestorContainer;
    const currentBlockElement = (commonAncestorNode.nodeType === Node.ELEMENT_NODE ? commonAncestorNode : commonAncestorNode.parentElement)?.closest('.editor-block');
    const blockId = currentBlockElement?.dataset.blockId;

    if (isSuggestActive && blockId) {
        const parentElement = commonAncestorNode.nodeType === Node.ELEMENT_NODE ? commonAncestorNode : commonAncestorNode.parentElement;
        const suggestionSpan = parentElement.closest('span.suggestion-added');

        const originalHtml = getSelectedHtml(currentRange);
        let newHtml = "";
        let metadata = { type: 'format', action: '', formatName: '', color: '', isToggle: false };

        const tempDiv = document.createElement('div');
        tempDiv.appendChild(currentRange.cloneContents());

        if (actionToPerform === 'reset') {
            if (lastColor && lastColor.type === 'text') {
                metadata.action = 'removeTextColor';
                metadata.formatName = 'Цвет текста';
                processRangeNodesGeneric(tempDiv, 'style', 'color', null);
            } else if (lastColor && lastColor.type === 'highlight') {
                metadata.action = 'removeHighlightColor';
                metadata.formatName = 'Цвет выделения';
                processRangeNodesGeneric(tempDiv, 'style', 'backgroundColor', null);
            } else {
                metadata.action = 'removeFormatting';
                metadata.formatName = 'Форматирование';
                processRangeNodesGeneric(tempDiv, 'style', 'color', null);
                processRangeNodesGeneric(tempDiv, 'style', 'backgroundColor', null);
            }
            newHtml = tempDiv.innerHTML;
            lastShortcutAction = 'reset';
        } else if (actionToPerform === 'apply' && lastColor?.value && lastColor?.type) {
            let styleProperty = '';
            if (lastColor.type === 'text') { styleProperty = 'color'; metadata.action = 'applyTextColor'; metadata.formatName = 'Цвет текста'; }
            else if (lastColor.type === 'highlight') { styleProperty = 'backgroundColor'; metadata.action = 'applyHighlightColor'; metadata.formatName = 'Цвет выделения'; }
            metadata.color = lastColor.value;

            const tempRange = document.createRange();
            tempRange.selectNodeContents(tempDiv);
            applyStyleToRange(tempRange, styleProperty, lastColor.value);
            newHtml = tempDiv.innerHTML;
            lastShortcutAction = 'apply';
        }

        if (metadata.action) {
            await recordSuggestion(blockId, originalHtml, newHtml, currentRange.cloneRange(), metadata);
            lastActionRange = currentRange.cloneRange();
            return;
        }
    }

    try {
        const timestamp = Date.now();
        startMarkerId = `${MARKER_ID_PREFIX}start-${timestamp}-${Math.random().toString(36).substring(2, 7)}`;
        endMarkerId = `${MARKER_ID_PREFIX}end-${timestamp}-${Math.random().toString(36).substring(2, 7)}`;
        const startMarker = document.createElement('span');
        startMarker.id = startMarkerId; startMarker.style.display = 'none'; startMarker.textContent = '\ufeff';
        const endMarker = document.createElement('span');
        endMarker.id = endMarkerId; endMarker.style.display = 'none'; endMarker.textContent = '\ufeff';
        const rangeForMarkers = currentRange.cloneRange();
        rangeForMarkers.collapse(false); rangeForMarkers.insertNode(endMarker);
        rangeForMarkers.setStart(currentRange.startContainer, currentRange.startOffset);
        rangeForMarkers.collapse(true); rangeForMarkers.insertNode(startMarker);
    } catch (e) {
        document.getElementById(startMarkerId)?.remove();
        document.getElementById(endMarkerId)?.remove();
        startMarkerId = null; endMarkerId = null; currentRange = null;
        lastActionRange = null; lastShortcutAction = null;
        return;
    }

    let rangeBetweenMarkers = null;
    const startNode = document.getElementById(startMarkerId);
    const endNode = document.getElementById(endMarkerId);
    let actionExecuted = false;

    if (startNode && endNode && startNode.parentNode && endNode.parentNode) {
        try {
            rangeBetweenMarkers = document.createRange();
            rangeBetweenMarkers.setStartAfter(startNode);
            rangeBetweenMarkers.setEndBefore(endNode);
            blocksToNormalize.clear();
            const walker = document.createTreeWalker(
                rangeBetweenMarkers.commonAncestorContainer,
                NodeFilter.SHOW_ELEMENT,
                { acceptNode: (node) => (node.matches && node.matches('.editor-block') && rangeBetweenMarkers.intersectsNode(node)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT }
            );
            let blockNodeWalked;
            while(blockNodeWalked = walker.nextNode()) { blocksToNormalize.add(blockNodeWalked); }
            const startBlock = startNode.closest('.editor-block');
            const endBlock = endNode.closest('.editor-block');
            if (startBlock) blocksToNormalize.add(startBlock);
            if (endBlock) blocksToNormalize.add(endBlock);
        } catch (e) { rangeBetweenMarkers = null; }
    }

    if (rangeBetweenMarkers) {
        try {
            if (actionToPerform === 'reset') {
                const rangeForColorReset = rangeBetweenMarkers.cloneRange();
                const rangeForBgReset = rangeBetweenMarkers.cloneRange();
                processRangeNodesGeneric(rangeForColorReset, 'style', 'color', null);
                processRangeNodesGeneric(rangeForBgReset, 'style', 'backgroundColor', null);
                actionExecuted = true;
                lastShortcutAction = 'reset';
            } else if (actionToPerform === 'apply' && lastColor?.value && lastColor?.type) {
                let styleProperty = '';
                let styleValueToApply = lastColor.value;
                if (lastColor.type === 'text') { styleProperty = 'color'; }
                else if (lastColor.type === 'highlight') { styleProperty = 'backgroundColor'; }
                if (styleProperty) {
                    const applyAffectedBlocks = applyStyleToRange(rangeBetweenMarkers, styleProperty, styleValueToApply);
                    if (applyAffectedBlocks.size > 0) {
                        actionExecuted = true;
                        lastShortcutAction = 'apply';
                    }
                }
            }
            if (actionExecuted) { debouncedSave(); }
            else { lastShortcutAction = null; lastActionRange = null; }
        } catch (error) {
            lastShortcutAction = null; lastActionRange = null;
        }
    } else {
        lastShortcutAction = null; lastActionRange = null;
    }

    const finalBlocksToNormalize = new Set(blocksToNormalize);
    setTimeout(() => {
        const rafStartNode = document.getElementById(startMarkerId);
        const rafEndNode = document.getElementById(endMarkerId);
        let restoredRange = null;
        try {
            if (rafStartNode && rafEndNode && rafStartNode.parentNode && rafEndNode.parentNode) {
                restoredRange = document.createRange();
                const startFocusableParent = rafStartNode.parentElement?.closest('[contenteditable="true"]');
                if (startFocusableParent && document.activeElement !== startFocusableParent) {
                    startFocusableParent.focus({ preventScroll: true });
                }
                restoredRange.setStartAfter(rafStartNode);
                restoredRange.setEndBefore(rafEndNode);
                const currentSelection = window.getSelection();
                if (currentSelection) {
                    currentSelection.removeAllRanges();
                    currentSelection.addRange(restoredRange);
                    lastActionRange = restoredRange.cloneRange();
                    if (finalBlocksToNormalize.size > 0) {
                        normalizeBlocks(finalBlocksToNormalize);
                    }
                }
            } else {
                lastActionRange = null; lastShortcutAction = null;
            }
        } catch (err) {
            lastActionRange = null; lastShortcutAction = null;
        }
        finally {
            document.getElementById(startMarkerId)?.remove();
            document.getElementById(endMarkerId)?.remove();
        }
    }, 0);
}

function getAllBlockIdsRecursiveFromEditor(parentElement) {
    const ids = [];
    if (!parentElement) return ids;
    const children = parentElement.children;
    for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (child.matches('.editor-block') && child.dataset.blockId) {
            ids.push(child.dataset.blockId);
            const blockType = child.dataset.blockType;
            if (blockType === 'toggle') {
                const toggleChildrenWrapper = child.querySelector(':scope > .toggle-main-content > .toggle-children-wrapper');
                if (toggleChildrenWrapper) {
                    ids.push(...getAllBlockIdsRecursiveFromEditor(toggleChildrenWrapper));
                }
            } else if (blockType === 'callout') {
                const calloutContentWrapper = child.querySelector(':scope > .callout-content-wrapper');
                if (calloutContentWrapper) {
                    ids.push(...getAllBlockIdsRecursiveFromEditor(calloutContentWrapper));
                }
            }
        }
    }
    return ids;
}

export async function handleGlobalShortcut(event, activeElement) {
    const isInputFocused = activeElement?.matches('input, textarea') || activeElement?.hasAttribute('contenteditable');
    const isTitleFocused = activeElement === currentDocTitleElement;
    const isEditorFocusedLoose = editorArea?.contains(activeElement);
    let isEditorContentFocused = isEditorFocusedLoose && activeElement?.closest('.block-content[contenteditable="true"], .toggle-title[contenteditable="true"]');
    const isCmdOrCtrl = event.metaKey || event.ctrlKey;

    if (event.key === 'Enter' && !isInputFocused) {
        const placeholderBlock = editorArea?.querySelector('.editor-block[data-placeholder-type="initial"]');
        if (placeholderBlock) {
            event.preventDefault();
            const editable = getEditableContentElement(placeholderBlock) || getToggleTitleElement(placeholderBlock);
            if (editable) {
                placeholderBlock.removeAttribute('data-placeholder-type');
                updatePlaceholderVisibility(placeholderBlock);
                requestAnimationFrame(() => focusAtStart(editable));
            }
            return true;
        }
    }

    if (isCmdOrCtrl && event.key.toLowerCase() === 'c') {
        if (isEditorFocusedLoose) {
            performCopy();
            return true;
        }
    }

    if (isCmdOrCtrl && event.key.toLowerCase() === 'a') {
        if (activeElement && activeElement.tagName === 'TEXTAREA' &&
            (activeElement.classList.contains('comment-textarea') || activeElement.closest('.comment-textarea-wrapper') || activeElement.classList.contains('suggestion-textarea') || activeElement.closest('.suggestion-textarea-wrapper') )) {
            return false;
        }
        if (isTitleFocused) { return false; }
        if (activeElement?.matches('.doc-title-text[contenteditable="true"]')) {
            return false;
        }
        event.preventDefault();
        const currentSelectAllState = getSelectAllState();

        if (isEditorContentFocused && currentSelectAllState < 1) {
            const currentFocusedContent = activeElement?.closest('.block-content[contenteditable="true"], .toggle-title[contenteditable="true"]');
            if (currentFocusedContent) {
                const range = document.createRange();
                range.selectNodeContents(currentFocusedContent);
                window.getSelection()?.removeAllRanges();
                window.getSelection()?.addRange(range);
                if (getSelectedBlockIds().size > 0) {
                    clearBlockSelection();
                }
                setSelectAllState(1);
                if (document.activeElement !== currentFocusedContent) {
                    currentFocusedContent.focus();
                    isEditorContentFocused = true;
                }
            }
        } else {
            const allBlockIds = getAllBlockIdsRecursiveFromEditor(editorArea);
            if (allBlockIds.length > 0) {
                clearSelectionStateData();
                allBlockIds.forEach(id => addSelectedBlockId(id));
                setSelectionAnchorId(allBlockIds[0]);
                setSelectionFocusId(allBlockIds[allBlockIds.length - 1]);
                updateSelectionVisuals();
                window.getSelection()?.removeAllRanges();
                setSelectAllState(2);
            } else {
                setSelectAllState(0);
            }
        }
        lastShortcutAction = null;
        lastActionRange = null;
        return true;
    }

    if (isCmdOrCtrl && !event.altKey && ['b', 'i', 'u', 's', 'e'].includes(event.key.toLowerCase())) {
        if (event.key.toLowerCase() === 's' && !event.shiftKey) { return false; }
        else if (isEditorFocusedLoose) {
           const key = event.key.toLowerCase();
           const isShift = event.shiftKey;
           const selection = window.getSelection();

           if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
                const range = selection.getRangeAt(0).cloneRange();
                const commonAncestor = range.commonAncestorContainer;
                const currentBlockElement = (commonAncestor.nodeType === Node.ELEMENT_NODE ? commonAncestor : commonAncestor.parentElement)?.closest('.editor-block');
                const blockId = currentBlockElement?.dataset.blockId;
                const isSuggestActive = getSuggestEditMode();

                let formatTag = null;
                let formatClass = null;
                let formatName = '';

                if (key === 'b') { formatTag = 'b'; formatName = 'Жирный'; }
                else if (key === 'i') { formatTag = 'i'; formatName = 'Курсивный'; }
                else if (key === 'u') { formatTag = 'u'; formatName = 'Подчеркнутый'; }
                else if (key === 's' && isShift) { formatTag = 's'; formatName = 'Зачеркнутый'; }
                else if (key === 'e') { formatClass = 'inline-code'; formatName = 'Код'; }
                else { return true; }

                if (isSuggestActive && blockId) {
                    event.preventDefault();
                    
                    const originalHtml = getSelectedHtml(range);
                    
                    const isAlreadyFormatted = (formatTag && isRangeAllTag(range, formatTag)) || (formatClass && isRangeAllClass(range, formatClass));

                    let newHtml = "";
                    if (isAlreadyFormatted) {
                        const tempDiv = document.createElement('div');
                        tempDiv.innerHTML = originalHtml;
                        const tempRange = document.createRange();
                        tempRange.selectNodeContents(tempDiv);
                        if(formatTag) removeTagFromRange(tempRange, formatTag);
                        if(formatClass) removeClassFromRange(tempRange, formatClass);
                        newHtml = tempDiv.innerHTML;
                    } else {
                        if(formatTag) newHtml = `<${formatTag}>${originalHtml}</${formatTag}>`;
                        if(formatClass) newHtml = `<span class="${formatClass}">${originalHtml}</span>`;
                    }
                    
                    if (originalHtml !== newHtml) {
                        await recordSuggestion(blockId, originalHtml, newHtml, range, { type: 'format', action: `formatToggle`, formatName: formatName });
                    }

                } else {
                    event.preventDefault();
                    const formatCommandMap = { b: 'bold', i: 'italic', u: 'underline' };
                    if (key in formatCommandMap) {
                        document.execCommand(formatCommandMap[key], false, null);
                    } else if (key === 's' && isShift) {
                        document.execCommand('strikeThrough', false, null);
                    } else if (key === 'e') {
                        toggleClassForRange(range, 'inline-code');
                    }
                    debouncedSave();
                }
           }
           lastShortcutAction = null;
           lastActionRange = null;
           return true;
        }
    }

    if (isCmdOrCtrl && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') {
        if (isEditorFocusedLoose) {
            event.preventDefault();
            const selection = window.getSelection();
            if (selection && selection.rangeCount > 0) {
                try {
                    const range = selection.getRangeAt(0).cloneRange();
                    if (!range.collapsed) {
                        showLinkMenu(range, range);
                    }
                } catch (err) {}
            }
            return true;
        }
    }

    if (isCmdOrCtrl && event.shiftKey && event.key.toLowerCase() === 'm') {
        if (isEditorFocusedLoose) {
            const selection = window.getSelection();
            if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
                const range = selection.getRangeAt(0).cloneRange();
                if (editorArea.contains(range.commonAncestorContainer)) {
                    event.preventDefault();
                    startCommenting(range);
                    return true;
                }
            }
        }
    }

    if ((event.key === 'Backspace' || event.key === 'Delete') && getSelectedBlockIds().size > 0) {
         event.preventDefault();
         const blocksToRemove = [];
         let firstBlockToRemove = null;
         let lastBlockToRemove = null;
         const orderedTopLevelIds = getBlockIdsInOrder(editorArea);
         const selectedIds = getSelectedBlockIds();
         selectedIds.forEach(id => {
             const block = editorArea?.querySelector(`.editor-block[data-block-id="${id}"]`);
             if (block) {
                 blocksToRemove.push(block);
                 const parentIsEditor = block.parentElement === editorArea;
                 const parentIsWrapper = block.parentElement?.matches('.callout-content-wrapper, .toggle-children-wrapper');
                 if (parentIsEditor || parentIsWrapper) {
                     const topLevelAncestor = parentIsEditor ? block : block.closest('.editor-area > .editor-block');
                     if (topLevelAncestor) {
                         const index = orderedTopLevelIds.indexOf(topLevelAncestor.dataset.blockId);
                         if (index !== -1) {
                             if (firstBlockToRemove === null || index < orderedTopLevelIds.indexOf(firstBlockToRemove.dataset.blockId)) firstBlockToRemove = topLevelAncestor;
                             if (lastBlockToRemove === null || index > orderedTopLevelIds.indexOf(lastBlockToRemove.dataset.blockId)) lastBlockToRemove = topLevelAncestor;
                         }
                     }
                 }
             }
         });
         if (blocksToRemove.length === 0) {
             clearBlockSelection();
             return true;
         }
         let focusNextBlock = null;
         let focusEnd = false;
         let blockAfterLastRemoved = null;
         if (lastBlockToRemove) {
             let nextSibling = lastBlockToRemove.nextElementSibling;
             while(nextSibling && !nextSibling.matches('.editor-block')) nextSibling = nextSibling.nextElementSibling;
             if (nextSibling?.matches('.editor-block')) {
                 focusNextBlock = nextSibling;
                 blockAfterLastRemoved = nextSibling;
             }
         }
         if (!focusNextBlock && firstBlockToRemove) {
             let prevSibling = firstBlockToRemove.previousElementSibling;
             while(prevSibling && !prevSibling.matches('.editor-block')) prevSibling = prevSibling.previousElementSibling;
             if (prevSibling?.matches('.editor-block')) {
                 focusNextBlock = prevSibling;
                 focusEnd = true;
             }
         }
         blocksToRemove.forEach(block => block.remove());
         clearBlockSelection();
         if (editorArea && editorArea.children.length === 0) {
             const newBlock = createBlockElement({ type: 'p', html: '' });
             if(newBlock) {
                 editorArea.appendChild(newBlock);
                 updatePlaceholderVisibility(newBlock);
             }
             focusNextBlock = null;
         } else if (focusNextBlock) {
             requestAnimationFrame(() => {
                 const content = getEditableContentElement(focusNextBlock) || getToggleTitleElement(focusNextBlock);
                 if (content) {
                     focusEnd ? focusAtEnd(content) : focusAtStart(content);
                     updatePlaceholderVisibility(focusNextBlock);
                 } else {
                     if (focusNextBlock.focus) focusNextBlock.focus?.();
                 }
                 if (blockAfterLastRemoved && !focusEnd) {
                     updateQuoteConnection(blockAfterLastRemoved);
                 } else if (focusNextBlock && focusEnd) {
                     updateQuoteConnectionsAround(focusNextBlock);
                 }
             });
         }
         saveDocumentContent();
         updateListAttributes();
         updateAllQuoteConnections();
         return true;
    }
    if (isCmdOrCtrl && event.key === '\\') { if (isEditorFocusedLoose) { event.preventDefault(); resetToParagraph(); return true; } }

    if (isCmdOrCtrl && event.shiftKey && !isTitleFocused && getSelectedBlockIds().size > 0 && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        moveSelectedBlocks(event.key === 'ArrowUp' ? -1 : 1);
        setSelectAllState(0);
        return true;
    }

    if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'h') {
        if (isEditorFocusedLoose || (window.getSelection && !window.getSelection().isCollapsed)) {
            event.preventDefault();
            await applyOrRemoveLastColor();
            return true;
        }
    }

    return false;
}

export function setupGlobalShortcuts() {
    document.addEventListener('keydown', (event) => {
        const activeElement = document.activeElement;
        handleGlobalShortcut(event, activeElement);

        if (!(event.metaKey || event.ctrlKey || event.altKey || event.key === 'Shift' || event.key.startsWith('Arrow') || event.key === 'Tab' || event.key === 'Escape' )) {
            if (event.key.length === 1 || ['Backspace', 'Delete', 'Enter'].includes(event.key)) {
                setSelectAllState(0);
                lastShortcutAction = null;
                lastActionRange = null;
                clearLastFormattingSuggestion();
            }
        }
    });

    editorArea?.addEventListener('blur', () => {
        const activeEl = document.activeElement;
        if (!activeEl || !activeEl.closest('.link-menu')) {
            lastShortcutAction = null;
            lastActionRange = null;
        }
    }, true);

    document.addEventListener('mousedown', () => {
        clearLastFormattingSuggestion();
    }, true);
}