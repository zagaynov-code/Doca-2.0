import { editorArea, mainContent } from './domElements.js';
import { getEditableContentElement, getToggleTitleElement } from './blockUtils.js';

let notificationElement = null;
let notificationTimeoutId = null;
const NOTIFICATION_DURATION = 3000;

function normalizeColor(colorStr) {
    if (!colorStr || typeof colorStr !== 'string') {
        return null;
    }
    const lowerColor = colorStr.toLowerCase().trim();
    if (lowerColor === 'transparent' || lowerColor.startsWith('rgba(') && lowerColor.endsWith(', 0)')) {
        return 'transparent';
    }
    if (lowerColor === 'inherit') {
        return 'inherit';
    }
    const temp = document.createElement('div');
    temp.style.color = '#111';
    temp.style.color = lowerColor;
    temp.style.display = 'none';
    document.body.appendChild(temp);
    let computedColor = null;
    try {
        computedColor = window.getComputedStyle(temp).color;
    } catch(e) {
    }
    document.body.removeChild(temp);
    if (!computedColor || computedColor === 'rgba(0, 0, 0, 0)') {
        if (lowerColor === 'transparent' || (lowerColor.startsWith('rgba(') && lowerColor.endsWith(', 0)'))) {
             return 'transparent';
        }
        return null;
    }
    return computedColor;
}

export function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

export function focusAtStart(element) {
    if (!element || !element.hasAttribute('contenteditable')) {
         return;
    }
    element.focus({ preventScroll: true });
    try {
        const selection = window.getSelection();
        const range = document.createRange();
        let firstContentNode = null;
        for (let i = 0; i < element.childNodes.length; i++) {
            const node = element.childNodes[i];
            if (node.nodeType === Node.TEXT_NODE && node.textContent.trim().length > 0) {
                firstContentNode = node;
                break;
            } else if (node.nodeType === Node.ELEMENT_NODE && node.tagName !== 'BR' && node.textContent.trim().length > 0) {
                 range.setStart(node, 0);
                 range.collapse(true);
                 selection.removeAllRanges();
                 selection.addRange(range);
                 return;
            }
        }
        if (firstContentNode) {
            range.setStart(firstContentNode, 0);
        } else {
            range.setStart(element, 0);
        }
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
    } catch (e) {
        element.focus();
    }
}

export function focusAtEnd(element) {
    if (!element || !element.hasAttribute('contenteditable')) {
        return;
    }
    element.focus({ preventScroll: true });
    try {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(element);
        range.collapse(false);
        selection.removeAllRanges();
        selection.addRange(range);
    } catch (e) {
        element.focus();
    }
}

export function focusAt(element, offset) {
    if (!element || !element.hasAttribute('contenteditable') || offset < 0) {
        if (element) focusAtEnd(element);
        return;
    }
    element.focus({ preventScroll: true });
    try {
        const selection = window.getSelection();
        const range = document.createRange();
        let charCount = 0;
        let nodeFound = false;
        function findNodeRecursive(node) {
            if (nodeFound) return;
            if (node.nodeType === Node.TEXT_NODE) {
                const nextCharCount = charCount + node.length;
                if (offset >= charCount && offset <= nextCharCount) {
                    range.setStart(node, offset - charCount);
                    range.collapse(true);
                    nodeFound = true;
                } else {
                    charCount = nextCharCount;
                }
            } else if (node.nodeType === Node.ELEMENT_NODE) {
                if (node.tagName === 'BR') {
                    if (offset === charCount) {
                         range.setStartBefore(node);
                         range.collapse(true);
                         nodeFound = true;
                         return;
                    }
                    charCount++;
                     if (offset === charCount) {
                         range.setStartAfter(node);
                         range.collapse(true);
                         nodeFound = true;
                     }
                } else {
                    for (let i = 0; i < node.childNodes.length && !nodeFound; i++) {
                        findNodeRecursive(node.childNodes[i]);
                    }
                }
            }
        }
        findNodeRecursive(element);
        if (!nodeFound) {
            range.selectNodeContents(element);
            range.collapse(false);
        }
        selection.removeAllRanges();
        selection.addRange(range);
    } catch (err) {
        focusAtEnd(element);
    }
}

export function getCursorPosition() {
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
        try {
            const range = selection.getRangeAt(0).cloneRange();
            return range;
        } catch (e) {
             return selection.getRangeAt(0);
        }
    }
    return null;
}

export function getCursorClientX(range = null) {
    const currentRange = range || getCursorPosition();
    if (!currentRange) {
        return null;
    }
    let rect;
    try {
        if (currentRange.collapsed) {
            const rects = currentRange.getClientRects();
            rect = rects.length > 0 ? rects[0] : null;
        } else {
            rect = currentRange.getBoundingClientRect();
        }
    } catch(e) {
        return null;
    }
    const clientX = rect ? rect.left : null;
    return clientX;
}

export function findOffsetForClientX(targetElement, clientX, targetY) {
    if (!targetElement || clientX === null || targetY === null) {
        return null;
    }
    try {
        if (document.caretPositionFromPoint) {
            const pos = document.caretPositionFromPoint(clientX, targetY);
            if (pos && targetElement.contains(pos.offsetNode)) {
                let offset = 0;
                let found = false;
                function traverse(node) {
                    if (found) return;
                    if (node === pos.offsetNode) {
                        offset += pos.offset;
                        found = true;
                        return;
                    }
                    if (node.nodeType === Node.TEXT_NODE) {
                        offset += node.length;
                    } else if (node.nodeType === Node.ELEMENT_NODE) {
                        if (node.tagName === 'BR') {
                            offset++;
                        } else {
                            for (let i = 0; i < node.childNodes.length; i++) {
                                traverse(node.childNodes[i]);
                                if (found) return;
                            }
                        }
                    }
                }
                traverse(targetElement);
                return found ? offset : null;
            } else {
                return null;
            }
        }
        else if (document.caretRangeFromPoint) {
            const range = document.caretRangeFromPoint(clientX, targetY);
            if (range && targetElement.contains(range.startContainer)) {
                return null;
            }
        }
        return null;
    } catch (err) {
        return null;
    }
}

export function formatNumberDecimal(num) {
    return String(num);
}

export function formatNumberLowerAlpha(num) {
    if (num <= 0) return '';
    let alpha = '';
    while (num > 0) {
        let remainder = (num - 1) % 26;
        alpha = String.fromCharCode(97 + remainder) + alpha;
        num = Math.floor((num - 1) / 26);
    }
    return alpha;
}

export function formatNumberLowerRoman(num) {
    if (num <= 0 || num >= 4000) return String(num);
    const romanMap = {
        M: 1000, CM: 900, D: 500, CD: 400, C: 100, XC: 90,
        L: 50, XL: 40, X: 10, IX: 9, V: 5, IV: 4, I: 1
    };
    let roman = '';
    for (let key in romanMap) {
        while (num >= romanMap[key]) {
            roman += key;
            num -= romanMap[key];
        }
    }
    return roman.toLowerCase();
}

export function getFormattedListNumber(number, indentLevel) {
    const num = Math.max(1, Math.floor(number));
    const formatLevel = Math.max(0, indentLevel) % 3;
    switch (formatLevel) {
        case 0: return formatNumberDecimal(num);
        case 1: return formatNumberLowerAlpha(num);
        case 2: return formatNumberLowerRoman(num);
        default: return String(num);
    }
}

export function showTemporaryErrorHighlight(blockElement) {
    if (!blockElement || !document.body.contains(blockElement)) return;
    const originalTransition = blockElement.style.transition;
    blockElement.style.transition = 'background-color 0.1s ease-out';
    blockElement.style.backgroundColor = 'rgba(255, 100, 100, 0.2)';
    setTimeout(() => {
        if (document.body.contains(blockElement)) {
            blockElement.style.backgroundColor = '';
            setTimeout(() => {
                if (document.body.contains(blockElement)) {
                    blockElement.style.transition = originalTransition;
                }
            }, 150);
        }
    }, 250);
}

function unwrapElement(element) {
    const parent = element.parentNode;
    if (!parent) return;
    while (element.firstChild) {
        parent.insertBefore(element.firstChild, element);
    }
    parent.removeChild(element);
}

function isNodeEffectivelyEmpty(node) {
    if (!node) return true;
    if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent.trim() === '';
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
        if (['BR', 'IMG'].includes(node.tagName)) return false;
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

export function processRangeNodesGeneric(range, attributeName, value, attributeValue) {
    const affectedBlocks = new Set();
    if (!range || !value) {
        return affectedBlocks;
    }

    const commonAncestor = range.commonAncestorContainer;
    const contentEditableRoot = commonAncestor.nodeType === Node.ELEMENT_NODE ?
        commonAncestor.closest('[contenteditable="true"]') :
        commonAncestor.parentElement?.closest('[contenteditable="true"]');

    if (!contentEditableRoot) {
        return affectedBlocks;
    }
    const block = contentEditableRoot.closest('.editor-block');
    if (block) affectedBlocks.add(block);

    if (attributeValue === null) {
        const tempRange = range.cloneRange();
        let extractedFragment;
        try {
            extractedFragment = tempRange.extractContents();
        } catch (e) {
            return affectedBlocks;
        }

        const tempDiv = document.createElement('div');
        tempDiv.appendChild(extractedFragment);

        const selector = (attributeName === 'tag') ? String(value).toLowerCase() :
                         (attributeName === 'class') ? `.${value}` : null;

        if (selector) {
            tempDiv.querySelectorAll(selector).forEach(el => {
                if (attributeName === 'tag') {
                    unwrapElement(el);
                } else if (attributeName === 'class') {
                    el.classList.remove(value);
                    if (el.tagName === 'SPAN' && !el.classList.length && (!el.style || el.style.length === 0) && !Array.from(el.attributes).some(attr => attr.name !== 'style' && attr.name !== 'class')) {
                        unwrapElement(el);
                    }
                }
            });
        } else if (attributeName === 'style') {
            const allElementsInFragment = [tempDiv, ...tempDiv.querySelectorAll('*')];
            allElementsInFragment.forEach(el => {
                if (el.style && el.style[value]) {
                    el.style.removeProperty(value);
                    if (el.tagName === 'SPAN' && !el.classList.length && (!el.style || el.style.length === 0) && !Array.from(el.attributes).some(attr => attr.name !== 'style' && attr.name !== 'class')) {
                        unwrapElement(el);
                    }
                }
            });
        }

        const processedFragment = document.createDocumentFragment();
        while(tempDiv.firstChild){
            processedFragment.appendChild(tempDiv.firstChild);
        }

        if(range.startContainer && document.body.contains(range.startContainer)){
            try {
                range.insertNode(processedFragment);
            } catch (e) {
            }
        }

    } else {
        const isFormattingTag = attributeName === 'tag' && ['B', 'I', 'U', 'S'].includes(String(value).toUpperCase());
        const tagName = isFormattingTag ? String(value).toUpperCase() : 'SPAN';
        const wrapperElement = document.createElement(tagName);

        if (attributeName === 'style') { wrapperElement.style[value] = attributeValue; }
        else if (attributeName === 'class') { wrapperElement.classList.add(value); }

        try {
            const rangeToWrap = range.cloneRange();
            if (!rangeToWrap.collapsed) {
                rangeToWrap.surroundContents(wrapperElement);
            }
        } catch (e) {
            try {
                if (!range.collapsed) {
                    const extracted = range.extractContents();
                    wrapperElement.appendChild(extracted);
                    range.insertNode(wrapperElement);
                    range.selectNodeContents(wrapperElement);
                }
            } catch (e2) {
            }
        }
    }

    if (contentEditableRoot && contentEditableRoot.normalize) {
        try {
            contentEditableRoot.normalize();
        } catch (e) {
        }
    }
    return affectedBlocks;
}

export function applyStyleToRange(range, styleProperty, styleValue) {
    let affectedBlocks = new Set();
    if (!range || range.collapsed || !styleProperty || !styleValue) {
        return affectedBlocks;
    }
    try {
        const startContainer = range.startContainer; const startOffset = range.startOffset; const endContainer = range.endContainer; const endOffset = range.endOffset;
        affectedBlocks = processRangeNodesGeneric(range, 'style', styleProperty, styleValue);
        if (document.body.contains(startContainer) && document.body.contains(endContainer)) {
            const validStartOffset = Math.min(startOffset, startContainer.length ?? 0); const validEndOffset = Math.min(endOffset, endContainer.length ?? 0);
            try {
                 range.setStart(startContainer, validStartOffset);
                 range.setEnd(endContainer, validEndOffset);
            } catch (e) {
            }
        }
    } catch (error) {
        if (range.commonAncestorContainer && range.commonAncestorContainer.normalize) {
            range.commonAncestorContainer.normalize();
        }
    }
    return affectedBlocks;
}

export function removeStyleFromRange(range, styleProperty) {
     let affectedBlocks = new Set();
     if (!range || !styleProperty) {
        return affectedBlocks;
     }
    try {
        const startContainer = range.startContainer; const startOffset = range.startOffset; const endContainer = range.endContainer; const endOffset = range.endOffset;
        affectedBlocks = processRangeNodesGeneric(range, 'style', styleProperty, null);
        if (document.body.contains(startContainer) && document.body.contains(endContainer)) {
            const validStartOffset = Math.min(startOffset, startContainer.length ?? 0); const validEndOffset = Math.min(endOffset, endContainer.length ?? 0);
            try {
                range.setStart(startContainer, validStartOffset);
                range.setEnd(endContainer, validEndOffset);
            } catch(e) {
            }
        }
    } catch (error) {
        if (range.commonAncestorContainer && range.commonAncestorContainer.normalize) {
            range.commonAncestorContainer.normalize();
        }
    }
    return affectedBlocks;
}

export function applyClassToRange(range, className) {
    let affectedBlocks = new Set();
    if (!range || range.collapsed || !className) { return affectedBlocks; }
    try {
        const startContainer = range.startContainer; const startOffset = range.startOffset; const endContainer = range.endContainer; const endOffset = range.endOffset;
        affectedBlocks = processRangeNodesGeneric(range, 'class', className, className);
        if (document.body.contains(startContainer) && document.body.contains(endContainer)) {
            const validStartOffset = Math.min(startOffset, startContainer.length ?? 0); const validEndOffset = Math.min(endOffset, endContainer.length ?? 0);
             try {
                range.setStart(startContainer, validStartOffset); range.setEnd(endContainer, validEndOffset);
             } catch(e) { }
        }
    } catch (error) {
        if (range.commonAncestorContainer && range.commonAncestorContainer.normalize) {
            range.commonAncestorContainer.normalize();
        }
    }
    return affectedBlocks;
}

export function removeClassFromRange(range, className) {
     let affectedBlocks = new Set();
     if (!range || !className) { return affectedBlocks; }
    try {
        const startContainer = range.startContainer; const startOffset = range.startOffset; const endContainer = range.endContainer; const endOffset = range.endOffset;
        affectedBlocks = processRangeNodesGeneric(range, 'class', className, null);
        if (document.body.contains(startContainer) && document.body.contains(endContainer)) {
            const validStartOffset = Math.min(startOffset, startContainer.length ?? 0); const validEndOffset = Math.min(endOffset, endContainer.length ?? 0);
            try {
                range.setStart(startContainer, validStartOffset);
                range.setEnd(endContainer, validEndOffset);
            } catch(e) { }
        }
    } catch (error) {
        if (range.commonAncestorContainer && range.commonAncestorContainer.normalize) {
            range.commonAncestorContainer.normalize();
        }
    }
    return affectedBlocks;
}

export function isRangeAllClass(range, className) {
    if (!range || range.collapsed || !className) {
        return false;
    }

    const walker = document.createTreeWalker(
        range.commonAncestorContainer,
        NodeFilter.SHOW_TEXT,
        {
            acceptNode: (node) => {
                if (node.nodeValue.trim() !== '' && range.intersectsNode(node)) {
                    return NodeFilter.FILTER_ACCEPT;
                }
                return NodeFilter.FILTER_REJECT;
            }
        }
    );

    let node = walker.nextNode();
    if (!node) {
        let commonAncestor = range.commonAncestorContainer;
        if (commonAncestor.nodeType === Node.TEXT_NODE) {
            commonAncestor = commonAncestor.parentElement;
        }
        return !!(commonAncestor && commonAncestor.closest(`.${className}`));
    }

    while (node) {
        let parent = node.parentElement;
        let isFormatted = false;
        while (parent && !parent.hasAttribute('contenteditable')) {
            if (parent.classList.contains(className)) {
                isFormatted = true;
                break;
            }
            parent = parent.parentElement;
        }
        if (isFormatted) {
            return true;
        }
        node = walker.nextNode();
    }

    return false;
}

export function toggleClassForRange(range, className) {
    let affectedBlocks = new Set();
    if (!range || !className) {
        return affectedBlocks;
    }
    if (range.collapsed) {
        return affectedBlocks;
    }
    const isAlreadyApplied = isRangeAllClass(range.cloneRange(), className);
    if (isAlreadyApplied) {
        affectedBlocks = removeClassFromRange(range, className);
    } else {
        affectedBlocks = applyClassToRange(range, className);
    }
    return affectedBlocks;
}

export function applyTagToRange(range, tagName) {
    let affectedBlocks = new Set();
    if (!range || range.collapsed || !tagName) { return affectedBlocks; }
    try {
        const startContainer = range.startContainer; const startOffset = range.startOffset; const endContainer = range.endContainer; const endOffset = range.endOffset;
        affectedBlocks = processRangeNodesGeneric(range, 'tag', tagName, tagName);
        if (document.body.contains(startContainer) && document.body.contains(endContainer)) {
            const validStartOffset = Math.min(startOffset, startContainer.length ?? 0); const validEndOffset = Math.min(endOffset, endContainer.length ?? 0);
            try {
                range.setStart(startContainer, validStartOffset); range.setEnd(endContainer, validEndOffset);
            } catch(e) { }
        }
    } catch (error) {
        if (range.commonAncestorContainer && range.commonAncestorContainer.normalize) {
            range.commonAncestorContainer.normalize();
        }
    }
    return affectedBlocks;
}

export function removeTagFromRange(range, tagName) {
    let affectedBlocks = new Set();
    if (!range || !tagName) { return affectedBlocks; }
    try {
        const startContainer = range.startContainer; const startOffset = range.startOffset; const endContainer = range.endContainer; const endOffset = range.endOffset;
        affectedBlocks = processRangeNodesGeneric(range, 'tag', tagName, null);
        if (document.body.contains(startContainer) && document.body.contains(endContainer)) {
            const validStartOffset = Math.min(startOffset, startContainer.length ?? 0); const validEndOffset = Math.min(endOffset, endContainer.length ?? 0);
            try {
                range.setStart(startContainer, validStartOffset);
                range.setEnd(endContainer, validEndOffset);
            } catch(e) { }
        }
    } catch (error) {
        if (range.commonAncestorContainer && range.commonAncestorContainer.normalize) {
            range.commonAncestorContainer.normalize();
        }
    }
    return affectedBlocks;
}

export function isRangeAllTag(range, tagName) {
    if (!range || range.collapsed || !tagName) {
        return false;
    }
    const upperTagName = tagName.toUpperCase();

    const walker = document.createTreeWalker(
        range.commonAncestorContainer,
        NodeFilter.SHOW_TEXT,
        {
            acceptNode: (node) => {
                if (node.nodeValue.trim() !== '' && range.intersectsNode(node)) {
                    return NodeFilter.FILTER_ACCEPT;
                }
                return NodeFilter.FILTER_REJECT;
            }
        }
    );

    let node = walker.nextNode();
    if (!node) {
        let commonAncestor = range.commonAncestorContainer;
         if (commonAncestor.nodeType === Node.TEXT_NODE) {
            commonAncestor = commonAncestor.parentElement;
        }
        const result = !!(commonAncestor && commonAncestor.closest(upperTagName));
        return result;
    }

    let allNodesAreInsideTag = true;
    while (node) {
        let parent = node.parentElement;
        let isFormatted = false;
        while (parent && !parent.hasAttribute('contenteditable')) {
            if (parent.nodeName === upperTagName) {
                isFormatted = true;
                break;
            }
            parent = parent.parentElement;
        }
        if (!isFormatted) {
            allNodesAreInsideTag = false;
            break;
        }
        node = walker.nextNode();
    }
    return allNodesAreInsideTag;
}

export function toggleTagForRange(range, tagName) {
    let affectedBlocks = new Set();
    if (!range || !tagName) {
        return affectedBlocks;
    }

    if (range.collapsed) {
        return affectedBlocks;
    }

    const isAlreadyApplied = isRangeAllTag(range.cloneRange(), tagName);

    if (isAlreadyApplied) {
        affectedBlocks = removeTagFromRange(range, tagName);
    } else {
        affectedBlocks = applyTagToRange(range, tagName);
    }
    return affectedBlocks;
}

export function isRangeAllStyle(range, styleProperty, styleValue) {
    if (!range || range.collapsed || !styleProperty || !styleValue) {
        return false;
    }
    const normalizedExpectedValue = styleValue;
    const commonAncestor = range.commonAncestorContainer;
    let allCovered = true;
    let foundRelevantNode = false;
    const isInEditableContext = (node) => {
        const editableParent = node.parentElement?.closest('[contenteditable="true"]');
        return editableParent && editorArea.contains(editableParent);
    };
    const walker = document.createTreeWalker(
        commonAncestor,
        NodeFilter.SHOW_TEXT,
        {
            acceptNode: function(node) {
                if (range.intersectsNode(node) && isInEditableContext(node) && node.nodeValue.trim() !== '') {
                    return NodeFilter.FILTER_ACCEPT;
                }
                return NodeFilter.FILTER_REJECT;
            }
        },
        false
    );
    let node = walker.nextNode();
    if (!node) {
        return false;
    }
    while (node) {
        foundRelevantNode = true;
        let currentNodeStyleValue = null;
        let elementToCheckStyle = node.parentElement;
        while (elementToCheckStyle && elementToCheckStyle !== editorArea && elementToCheckStyle.hasAttribute('contenteditable') === false) {
            if (elementToCheckStyle.nodeType === Node.ELEMENT_NODE) {
                try {
                     const computedStyle = window.getComputedStyle(elementToCheckStyle);
                     const directStyle = elementToCheckStyle.style.getPropertyValue(styleProperty);
                     currentNodeStyleValue = directStyle || computedStyle.getPropertyValue(styleProperty);
                     if (currentNodeStyleValue && currentNodeStyleValue.trim() !== '') break;
                } catch (e) {
                     currentNodeStyleValue = null;
                }
            }
            elementToCheckStyle = elementToCheckStyle.parentElement;
        }
        if (!currentNodeStyleValue && editorArea.contains(node)) {
             const rootEditable = node.parentElement?.closest('[contenteditable="true"]');
             if (rootEditable) {
                 try {
                     currentNodeStyleValue = window.getComputedStyle(rootEditable).getPropertyValue(styleProperty);
                 } catch(e) {}
             }
        }

        const normalizedCurrentValue = (styleProperty === 'color' || styleProperty === 'backgroundColor') ? normalizeColor(currentNodeStyleValue) : currentNodeStyleValue;

        if (normalizedCurrentValue !== normalizedExpectedValue) {
            allCovered = false;
            break;
        }
        node = walker.nextNode();
    }
    return foundRelevantNode && allCovered;
}

export function normalizeBlocks(blocks) {
    blocks.forEach(block => {
        const contentElements = block.querySelectorAll('[contenteditable="true"]');
        contentElements.forEach(contentElement => {
             if (editorArea.contains(contentElement)) {
                try {
                    contentElement.normalize();
                } catch (e) {
                }
            }
        });
    });
}

function ensureGlobalNotificationDOM() {
    if (notificationElement && document.body.contains(notificationElement)) {
        return;
    }
    if (notificationElement) {
        notificationElement.remove();
        notificationElement = null;
    }

    notificationElement = document.createElement('div');
    notificationElement.id = 'editor-global-notification';
    document.body.appendChild(notificationElement);
}

export function showNotification(message, iconSrc = 'Icons/Circle Check.svg') {
    ensureGlobalNotificationDOM();
    if (!notificationElement) {
        return;
    }

    notificationElement.innerHTML = `
        <img src="${iconSrc}" alt="" class="icon">
        <span>${message}</span>
    `;

    const commentsButton = document.getElementById('comments-button');
    if (commentsButton) {
        const buttonRect = commentsButton.getBoundingClientRect();
        notificationElement.style.display = 'flex';
        const notificationRect = notificationElement.getBoundingClientRect();
        
        const top = buttonRect.top + (buttonRect.height / 2) - (notificationRect.height / 2);
        const left = buttonRect.left - notificationRect.width - 10;

        notificationElement.style.top = `${top}px`;
        notificationElement.style.left = `${left}px`;
        notificationElement.style.right = 'auto';
    } else {
        notificationElement.style.top = '15px';
        notificationElement.style.right = '20px';
        notificationElement.style.left = 'auto';
    }

    notificationElement.classList.add('visible');

    if (notificationTimeoutId) {
        clearTimeout(notificationTimeoutId);
    }

    notificationTimeoutId = setTimeout(() => {
        hideGlobalNotification();
    }, NOTIFICATION_DURATION);
}

function hideGlobalNotification() {
    if (notificationElement) {
        notificationElement.classList.remove('visible');
    }
    if (notificationTimeoutId) {
        clearTimeout(notificationTimeoutId);
        notificationTimeoutId = null;
    }
}

export function getSelectedHtml(range) {
    if (!range || range.collapsed) {
        return "";
    }
    const fragment = range.cloneContents();
    const div = document.createElement('div');
    div.appendChild(fragment);
    return div.innerHTML;
}

export function isValidURL(string) {
    try {
        new URL(string);
        return true;
    } catch (_) {
        return false;
    }
}

function getEditableParts(blockElement) {
    if (!blockElement) return [];
    const parts = [];
    const mainContentEl = getEditableContentElement(blockElement);
    if (mainContentEl) parts.push(mainContentEl);
    const toggleTitle = getToggleTitleElement(blockElement);
    if (toggleTitle && !parts.includes(toggleTitle)) parts.push(toggleTitle);
    return parts;
}

export function calculateOffsets(range, blockElement) {
    const editableParts = getEditableParts(blockElement);
    if (editableParts.length === 0 || !range) return { startOffset: -1, endOffset: -1 };

    let cumulativeOffset = 0;
    let startOffset = -1;
    let endOffset = -1;

    for (const part of editableParts) {
        if (startOffset !== -1 && endOffset !== -1) break;

        const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
        let node;
        while (node = walker.nextNode()) {
            const nodeLength = node.length;
            if (startOffset === -1 && node === range.startContainer) {
                startOffset = cumulativeOffset + range.startOffset;
            }
            if (endOffset === -1 && node === range.endContainer) {
                endOffset = cumulativeOffset + range.endOffset;
            }
            if (startOffset !== -1 && endOffset !== -1) break;
            cumulativeOffset += nodeLength;
        }
    }

    if (startOffset === -1 && editableParts.some(part => part.contains(range.startContainer))) {
        startOffset = 0;
    }
    if (endOffset === -1 && editableParts.some(part => part.contains(range.endContainer))) {
        endOffset = cumulativeOffset;
    }

    return { startOffset, endOffset };
}

export function createRangeFromOffsets(blockElement, startOffset, endOffset) {
    const editableParts = getEditableParts(blockElement);
    if (editableParts.length === 0 || startOffset < 0 || endOffset < 0) return null;

    let cumulativeOffset = 0;
    let startNode = null, startOffsetInNode = 0;
    let endNode = null, endOffsetInNode = 0;

    for (const part of editableParts) {
        if (startNode && endNode) break;
        const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
        let node;
        while (node = walker.nextNode()) {
            const nodeLength = node.length;
            if (!startNode && startOffset >= cumulativeOffset && startOffset <= cumulativeOffset + nodeLength) {
                startNode = node;
                startOffsetInNode = startOffset - cumulativeOffset;
            }
            if (!endNode && endOffset >= cumulativeOffset && endOffset <= cumulativeOffset + nodeLength) {
                endNode = node;
                endOffsetInNode = endOffset - cumulativeOffset;
            }
            if (startNode && endNode) break;
            cumulativeOffset += nodeLength;
        }
    }

    if (startNode && endNode) {
        try {
            const range = document.createRange();
            range.setStart(startNode, startOffsetInNode);
            range.setEnd(endNode, endOffsetInNode);
            return range;
        } catch (e) {
            return null;
        }
    }
    return null;
}