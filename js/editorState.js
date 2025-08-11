import { editorArea } from './domElements.js';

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

function isBlockContentEmpty(contentEditableElement) {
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

function getEditableContentElement(blockElement) {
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

function getToggleTitleElement(toggleBlockElement) {
    if (!toggleBlockElement || toggleBlockElement.dataset.blockType !== 'toggle') return null;
    return toggleBlockElement.querySelector('.toggle-title[contenteditable="true"]');
}