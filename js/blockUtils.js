import { editorArea } from './domElements.js';
import { createBlockElement } from './blockFactory.js';
import { saveDocumentContent } from './documentManager.js';
import { updateListAttributes } from './listManager.js';
import { updateQuoteConnectionsAround } from './quoteManager.js';
import { focusAtStart } from './utils.js';

function hasVisibleContentRecursive(node) {
    if (!node) return false;

    if (node.nodeType === Node.TEXT_NODE) {
        return node.nodeValue.trim() !== '';
    }

    if (node.nodeType === Node.ELEMENT_NODE) {
        if (['IMG', 'VIDEO', 'IFRAME', 'HR', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(node.tagName)) {
            return true;
        }
        if (node.tagName === 'BR') {
            return false;
        }

        for (let i = 0; i < node.childNodes.length; i++) {
            if (hasVisibleContentRecursive(node.childNodes[i])) {
                return true;
            }
        }
    }
    return false;
}

export function isBlockContentEmpty(contentEditableElement) {
    if (!contentEditableElement) return true;

    if (!contentEditableElement.hasChildNodes()) {
        return true;
    }

    if (contentEditableElement.childNodes.length === 1 && contentEditableElement.firstChild.nodeName === 'BR') {
        return true;
    }

    for (let i = 0; i < contentEditableElement.childNodes.length; i++) {
        if (hasVisibleContentRecursive(contentEditableElement.childNodes[i])) {
            return false;
        }
    }

    return true;
}

export function getBlockElement(element) {
    if (!element) return null;
    return element.closest('.editor-block');
}

export function getEditableContentElement(blockElement) {
    if (!blockElement) return null;
    const blockType = blockElement.dataset.blockType;
    if (blockType === 'callout') {
        return blockElement.querySelector('.callout-content-wrapper .block-content[contenteditable="true"]');
    }
    if (blockType === 'toggle') {
        return blockElement.querySelector('.toggle-title[contenteditable="true"]');
    }
    return blockElement.querySelector('.block-content[contenteditable="true"]');
}

export function getCalloutPrimaryContentElement(calloutBlockElement) {
    if (!calloutBlockElement || calloutBlockElement.dataset.blockType !== 'callout') return null;
    return calloutBlockElement.querySelector('.callout-content-wrapper > .block-content[contenteditable="true"]');
}

export function getToggleTitleElement(toggleBlockElement) {
    if (!toggleBlockElement || toggleBlockElement.dataset.blockType !== 'toggle') return null;
    return toggleBlockElement.querySelector('.toggle-title[contenteditable="true"]');
}

export function getToggleChildrenWrapperElement(toggleBlockElement) {
    if (!toggleBlockElement || toggleBlockElement.dataset.blockType !== 'toggle') return null;
    return toggleBlockElement.querySelector('.toggle-children-wrapper');
}

export function getBlockParentContainer(blockElement) {
    if (!blockElement) return null;
    const parent = blockElement.parentElement;
    if (!parent) return null;

    if (parent.classList.contains('callout-content-wrapper') || parent.classList.contains('toggle-children-wrapper')) {
        return parent;
    }
    if (parent === editorArea) {
        return editorArea;
    }
    return parent;
}

function isNodeEffectivelyEmpty(node) {
    if (!node) return true;
    if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent.trim() === '';
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
        if (['BR', 'IMG', 'VIDEO', 'IFRAME'].includes(node.tagName)) return false;
        if (node.classList && (node.classList.contains('suggestion-added') || node.classList.contains('suggestion-deleted'))) {
            return node.textContent.trim() === '';
        }
        if (!node.hasChildNodes()) return true;
        for (let i = 0; i < node.childNodes.length; i++) {
            if (!isNodeEffectivelyEmpty(node.childNodes[i])) {
                return false;
            }
        }
        return true;
    }
    return true;
}

function isEffectivelyAtRealEndOfNode(container, offset, rootElement) {
    let currentNode = container;
    let currentOffset = offset;

    if (currentNode.nodeType === Node.TEXT_NODE) {
        if (currentOffset < currentNode.nodeValue.length) {
            return false;
        }
    } else if (currentNode.nodeType === Node.ELEMENT_NODE) {
        if (currentOffset < currentNode.childNodes.length) {
            return false;
        }
    }

    while (currentNode && currentNode !== rootElement) {
        let nextSibling = currentNode.nextSibling;
        while (nextSibling) {
            if (nextSibling.nodeType === Node.TEXT_NODE && nextSibling.nodeValue.trim() !== "") {
                return false;
            }
            if (nextSibling.nodeType === Node.ELEMENT_NODE && nextSibling.tagName !== 'BR') {
                if (!isNodeEffectivelyEmpty(nextSibling)) {
                    return false;
                }
            }
            nextSibling = nextSibling.nextSibling;
        }
        currentNode = currentNode.parentNode;
    }
    return currentNode === rootElement;
}

export function isCursorAtStartOfContent(range, contentEditableElement) {
    if (!range || !contentEditableElement) return false;
    if (!range.collapsed) return false;
    const testRange = document.createRange();
    testRange.selectNodeContents(contentEditableElement);
    testRange.setEnd(range.startContainer, range.startOffset);

    const textBeforeCursor = testRange.toString();
    if (/\S/.test(textBeforeCursor)) {
        return false;
    }

    let hasVisibleElementBefore = false;
    const walker = document.createTreeWalker(contentEditableElement, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, null, false);
    let node;
    while(node = walker.nextNode()) {
        if (range.comparePoint(node, 0) === 0 && range.startOffset === 0 && node === range.startContainer) break;

        if (node.nodeType === Node.ELEMENT_NODE && ['IMG', 'VIDEO', 'IFRAME'].includes(node.tagName)) {
            hasVisibleElementBefore = true;
            break;
        }
        if (node.nodeType === Node.TEXT_NODE && node.nodeValue.trim() !== '') {
             if (range.startContainer === node && range.startOffset > 0) {
                 if (node.nodeValue.substring(0, range.startOffset).trim() !== '') {
                    hasVisibleElementBefore = true;
                    break;
                 }
             } else if (range.comparePoint(node, 0) > 0) {
                hasVisibleElementBefore = true;
                break;
             }
        }
        if (node === range.startContainer && range.startOffset === 0) break;
         if (range.comparePoint(node, node.nodeType === Node.TEXT_NODE ? node.length : node.childNodes.length) <= 0 && node.contains(range.startContainer)) break;
    }
    if (hasVisibleElementBefore) return false;

    return true;
}

export function isCursorAtEndOfContent(range, contentEditableElement) {
    if (!range || !contentEditableElement) return false;
    if (!range.collapsed) return false;
    const testRange = document.createRange();
    testRange.selectNodeContents(contentEditableElement);
    testRange.setStart(range.endContainer, range.endOffset);
    const textAfterCursor = testRange.toString().trim();
    if (textAfterCursor === "") return true;
    return isEffectivelyAtRealEndOfNode(range.endContainer, range.endOffset, contentEditableElement);
}

export function isCursorOnFirstVisualLine(range, contentEditableElement) {
    if (!range || !range.collapsed || !contentEditableElement) return false;
    if (isBlockContentEmpty(contentEditableElement)) return true;

    try {
        const cursorRects = range.getClientRects();
        if (cursorRects.length === 0) return true;
        const cursorTop = cursorRects[0].top;

        const startRange = document.createRange();
        startRange.selectNodeContents(contentEditableElement);
        startRange.collapse(true);
        const startRects = startRange.getClientRects();
        if (startRects.length === 0) return true;
        const startTop = startRects[0].top;

        return cursorTop <= startTop + 2;
    } catch (e) {
        return true;
    }
}

export function isCursorOnLastVisualLine(range, contentEditableElement) {
    if (!range || !range.collapsed || !contentEditableElement) return false;
    if (isBlockContentEmpty(contentEditableElement)) return true;

    try {
        const cursorRects = range.getClientRects();
        if (cursorRects.length === 0) return true;
        const cursorBottom = cursorRects[0].bottom;

        const endRange = document.createRange();
        endRange.selectNodeContents(contentEditableElement);
        endRange.collapse(false);

        const tempSpan = document.createElement('span');
        tempSpan.textContent = '\ufeff';
        endRange.insertNode(tempSpan);
        const endRects = tempSpan.getClientRects();
        tempSpan.remove();

        if (endRects.length === 0) return true;
        const endBottom = endRects[0].bottom;

        return cursorBottom >= endBottom - 2;
    } catch (e) {
        return true;
    }
}

export function updatePlaceholderVisibility(blockElement, forceHide = false) {
    if (!blockElement) return;
    const contentEditable = getEditableContentElement(blockElement) || getToggleTitleElement(blockElement);
    if (!contentEditable) return;

    if (forceHide) {
        contentEditable.classList.remove('is-empty');
        return;
    }

    const isEmpty = isBlockContentEmpty(contentEditable);
    const isFocused = document.activeElement === contentEditable;

    const isFirstBlock = blockElement.parentElement === editorArea && blockElement === editorArea.firstElementChild;

    if (isEmpty && (isFocused || isFirstBlock)) {
        contentEditable.classList.add('is-empty');
    } else {
        contentEditable.classList.remove('is-empty');
    }
}

export function splitBlockAfterNode(originalBlock, splitPointNode) {
    if (!originalBlock || !splitPointNode || !originalBlock.contains(splitPointNode) || !splitPointNode.parentNode) {
        return null;
    }

    const contentEditable = getEditableContentElement(originalBlock);
    if (!contentEditable || !contentEditable.contains(splitPointNode)) {
        return null;
    }

    const parentContainer = getBlockParentContainer(originalBlock);
    if (!parentContainer) {
        return null;
    }

    const rangeToExtract = document.createRange();
    try {
        if (!contentEditable.contains(splitPointNode)) {
            return null;
        }
        rangeToExtract.setStartAfter(splitPointNode);
        rangeToExtract.setEnd(contentEditable, contentEditable.childNodes.length);
    } catch (e) {
        return null;
    }

    let contentAfterSplitFragment;
    try {
        contentAfterSplitFragment = rangeToExtract.extractContents();
    } catch (e) {
        return null;
    }

    if (splitPointNode) {}

    const tempDiv = document.createElement('div');
    tempDiv.appendChild(contentAfterSplitFragment);
    const contentForNewBlock = tempDiv.innerHTML;

    if (contentEditable.normalize) {
        try { contentEditable.normalize(); } catch(normErr) {}
    }
    updatePlaceholderVisibility(originalBlock);

    const originalBlockType = originalBlock.dataset.blockType || 'p';
    const originalIndentLevel = parseInt(originalBlock.dataset.indentLevel || '0', 10);
    const originalListType = originalBlock.dataset.listType || null;
    const originalInQuote = originalBlock.hasAttribute('data-in-quote');
    const originalChecked = originalBlock.dataset.checked === 'true';

    let newBlockDataType = 'p';
    let newBlockDataListType = null;
    let newBlockDataIndentLevel = originalIndentLevel;
    let newBlockDataInQuote = originalInQuote;
    let newBlockDataChecked = false;

    if (originalBlockType === 'li' || originalBlockType === 'todo') {
        newBlockDataType = originalBlockType;
        newBlockDataListType = originalListType;
        newBlockDataChecked = (originalBlockType === 'todo') ? false : undefined;
    } else {
        newBlockDataIndentLevel = 0;
        newBlockDataInQuote = false;
    }

    const newBlockData = {
        type: newBlockDataType,
        html: contentForNewBlock,
        indentLevel: newBlockDataIndentLevel,
        inQuote: newBlockDataInQuote,
        listType: newBlockDataListType,
        checked: newBlockDataChecked,
    };

    if (!newBlockData.listType) delete newBlockData.listType;
    if (newBlockData.checked === undefined) delete newBlockData.checked;
    if (newBlockData.indentLevel === 0 && !['li', 'todo'].includes(newBlockData.type)) delete newBlockData.indentLevel;
    if (!newBlockData.inQuote) delete newBlockData.inQuote;

    const newBlockElement = createBlockElement(newBlockData);

    if (newBlockElement) {
        parentContainer.insertBefore(newBlockElement, originalBlock.nextSibling);
        updatePlaceholderVisibility(newBlockElement);
        updateQuoteConnectionsAround(newBlockElement);
        updateListAttributes();
        saveDocumentContent();

        requestAnimationFrame(() => {
            const elToFocus = getEditableContentElement(newBlockElement);
            if (elToFocus && document.body.contains(elToFocus)) {
                focusAtStart(elToFocus);
            } else {
            }
        });
        return newBlockElement;
    }
    return null;
}