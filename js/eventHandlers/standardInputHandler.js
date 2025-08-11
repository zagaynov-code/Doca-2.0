import {
    setSelectAllState,
    setLastCursorXPosition,
    getNextBlockIdAndIncrement,
    getLastCursorXPosition,
    getSelectedBlockIds,
    hasSelectedBlockId,
    clearSelectedBlockIds as clearSelectionStateData,
    addSelectedBlockId
} from '../state.js';
import {
    isBlockContentEmpty,
    getEditableContentElement,
    getBlockParentContainer,
    getToggleTitleElement,
    getToggleChildrenWrapperElement,
    isCursorAtStartOfContent,
    isCursorAtEndOfContent,
    getCalloutPrimaryContentElement,
    updatePlaceholderVisibility,
    getBlockElement,
    isCursorOnFirstVisualLine,
    isCursorOnLastVisualLine
} from '../blockUtils.js';
import {
    focusAtStart,
    focusAtEnd,
    focusAt,
    getCursorClientX,
    findOffsetForClientX,
    showTemporaryErrorHighlight,
    getCursorPosition
} from '../utils.js';
import {
    calculateLength,
    rangesAreEqual
} from './keyboardUtils.js';
import {
    updateListAttributes
} from '../listManager.js';
import {
    updateQuoteConnectionsAround,
    updateAllQuoteConnections,
    updateQuoteConnection
} from '../quoteManager.js';
import {
    saveDocumentContent,
    debouncedSave
} from '../documentManager.js';
import {
    changeBlockType,
    resetToParagraph
} from '../blockFormatter.js';
import {
    createBlockElement
} from '../blockFactory.js';
import {
    showMenu as showSlashMenu,
    isMenuActive,
    handleMenuKeyDown
} from '../slashMenuController.js';
import {
    editorArea
} from '../domElements.js';
import {
    MAX_INDENT_LEVEL,
    MAX_OL_INDENT_LEVEL,
    MAX_UL_INDENT_LEVEL
} from '../config.js';
import {
    clearBlockSelection
} from '../selectionManager.js';

function isQuoteBlock(blockElement) {
    return !!blockElement?.matches('.editor-block[data-block-type="quote"], .editor-block[data-in-quote="true"]');
}

function findTextNodeAtOffset(element, targetOffset) {
    let currentOffset = 0;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, null, false);
    let node;
    while (node = walker.nextNode()) {
        const nodeLength = node.textContent.length;
        if (currentOffset + nodeLength >= targetOffset) {
            return {
                node: node,
                offsetInNode: targetOffset - currentOffset
            };
        }
        currentOffset += nodeLength;
    }
    return null;
}

export function handleInlineMarkdown(event) {
    const selection = window.getSelection();
    if (!selection || !selection.isCollapsed || selection.rangeCount === 0) {
        return false;
    }

    const range = selection.getRangeAt(0);
    const container = range.startContainer;
    const contentEditable = container.nodeType === Node.ELEMENT_NODE ?
        container.closest('[contenteditable="true"]') :
        container.parentElement?.closest('[contenteditable="true"]');

    if (!contentEditable) {
        return false;
    }

    const markdownPatterns = [{
        regex: /(?:\s|^)(\*\*)([^\*\s].*?)\*\*$/,
        tag: 'b'
    }, {
        regex: /(?:\s|^)(__)([^_\s].*?)__$/,
        tag: 'b'
    }, {
        regex: /(?:\s|^)(\*)([^\*\s].*?)\*$/,
        tag: 'i'
    }, {
        regex: /(?:\s|^)(_)([^_\s].*?)_$/,
        tag: 'i'
    }, {
        regex: /(?:\s|^)(~~)([^~\s].*?)~~$/,
        tag: 's'
    }, {
        regex: /(?:\s|^)(`)([^`\s].*?)`$/,
        className: 'inline-code'
    }, {
        regex: /(?:\s|^)(\+\+)([^\+\s].*?)\+\+$/,
        tag: 'u'
    }, ];

    let textBeforeCursor = '';
    const walker = document.createTreeWalker(contentEditable, NodeFilter.SHOW_TEXT);
    let currentNode;
    while (currentNode = walker.nextNode()) {
        if (currentNode === range.startContainer) {
            textBeforeCursor += currentNode.textContent.slice(0, range.startOffset);
            break;
        }
        textBeforeCursor += currentNode.textContent;
    }


    for (const pattern of markdownPatterns) {
        const match = textBeforeCursor.match(pattern.regex);
        if (match) {
            event.preventDefault();
            const leadingWhitespace = match[0].match(/^\s*/)[0];
            const matchContent = match[2];
            const matchLength = match[0].length - leadingWhitespace.length;
            const startIndex = textBeforeCursor.length - matchLength;

            const startPos = findTextNodeAtOffset(contentEditable, startIndex);
            const endPos = findTextNodeAtOffset(contentEditable, textBeforeCursor.length);

            if (startPos && endPos) {
                const newRange = document.createRange();
                newRange.setStart(startPos.node, startPos.offsetInNode);
                newRange.setEnd(endPos.node, endPos.offsetInNode);
                newRange.deleteContents();

                const newElement = document.createElement(pattern.tag || 'span');
                if (pattern.className) newElement.className = pattern.className;
                newElement.textContent = matchContent;

                const rangeToInsert = selection.getRangeAt(0);
                rangeToInsert.insertNode(newElement);

                const spaceNode = document.createTextNode('\u00A0');
                rangeToInsert.setStartAfter(newElement);
                rangeToInsert.collapse(true);
                rangeToInsert.insertNode(spaceNode);
                selection.collapse(spaceNode, 1);

                return true;
            }
        }
    }

    return false;
}

export function handleStandardKeyDown(e, currentBlock, blockId, range) {
    if (isMenuActive()) {
        if (handleMenuKeyDown(e)) {
            return true;
        }
    }

    const targetElement = e.target;
    const blockType = currentBlock.dataset.blockType || 'p';
    const isInQuote = currentBlock.hasAttribute('data-in-quote') || blockType === 'quote';
    const calloutWrapper = currentBlock.parentElement?.closest('.callout-content-wrapper');
    const isInCalloutWrapper = !!calloutWrapper;
    const toggleChildrenWrapper = currentBlock.parentElement?.closest('.toggle-children-wrapper');
    const isInToggleWrapper = !!toggleChildrenWrapper;
    const isInsideContainer = isInCalloutWrapper || isInToggleWrapper;
    const currentIndentLevel = parseInt(currentBlock.dataset.indentLevel || '0', 10);
    const parentCalloutBlock = isInCalloutWrapper ? calloutWrapper.closest('.editor-block[data-block-type="callout"]') : null;
    const toggleBlock = targetElement.closest('.editor-block[data-block-type="toggle"]');
    const isToggleTitleFocused = targetElement.matches('.toggle-title') && !!toggleBlock;
    const parentToggleBlock = isInToggleWrapper ? toggleChildrenWrapper.closest('.editor-block[data-block-type="toggle"]') : null;
    const isToggleOpen = parentToggleBlock ? parentToggleBlock.dataset.isOpen === 'true' : (toggleBlock ? toggleBlock.dataset.isOpen === 'true' : false);
    const parentContainer = getBlockParentContainer(currentBlock);
    if (!parentContainer) {
        return false;
    }
    const isToggleInsideCallout = isInToggleWrapper && parentToggleBlock && parentToggleBlock.parentElement?.closest('.callout-content-wrapper');
    const isCollapsed = range?.collapsed;
    const initialTextContent = targetElement.textContent;
    let blockIsEmpty = false;
    let cursorIsAtStart = false;
    if (range) {
        blockIsEmpty = isBlockContentEmpty(targetElement);
        cursorIsAtStart = isCursorAtStartOfContent(range, targetElement);
    }

    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') {
        setLastCursorXPosition(null);
    }

    if (e.key === '/') {
        if (blockIsEmpty && blockType === 'p' && cursorIsAtStart && !isInQuote && !isInsideContainer && !currentBlock.hasAttribute('data-placeholder-type')) {
            e.preventDefault();
            const contentEditableElement = getEditableContentElement(currentBlock);
            if (contentEditableElement) {
                contentEditableElement.textContent = 'Выберите блок';
                contentEditableElement.classList.add('is-slash-placeholder');
            }
            showSlashMenu(currentBlock);
            return true;
        }
    } else if (e.key === 'Tab') {
        e.preventDefault();
        setSelectAllState(0);
        let targetBlockForIndent = currentBlock;
        if (targetBlockForIndent.dataset.blockType === 'callout' || isToggleTitleFocused) {
            showTemporaryErrorHighlight(targetBlockForIndent);
            return true;
        }
        if (targetBlockForIndent.hasAttribute('data-in-quote')) {
            showTemporaryErrorHighlight(targetBlockForIndent);
            return true;
        }
        let requiresSave = false;
        let requiresListUpdate = false;
        let currentLevel = parseInt(targetBlockForIndent.dataset.indentLevel || '0', 10);
        let newLevel;
        let indentChanged = false;
        const targetBlockType = targetBlockForIndent.dataset.blockType;
        const currentListTypeForMax = targetBlockForIndent.dataset.listType;
        if (e.shiftKey) {
            if (currentLevel > 0) {
                newLevel = currentLevel - 1;
                targetBlockForIndent.setAttribute('data-indent-level', String(newLevel));
                if (newLevel === 0 && !['li', 'todo'].includes(targetBlockType)) {
                    targetBlockForIndent.removeAttribute('data-indent-level');
                }
                indentChanged = true;
            } else {
                if (['li', 'todo'].includes(targetBlockType)) {
                    changeBlockType(targetBlockForIndent, 'p', null, {
                        indentLevel: 0
                    });
                    indentChanged = false;
                    requiresSave = false;
                    requiresListUpdate = false;
                } else {
                    indentChanged = false;
                }
            }
        } else {
            let maxIndentForBlock = MAX_INDENT_LEVEL;
            if (targetBlockType === 'li') {
                if (currentListTypeForMax === 'ol') maxIndentForBlock = MAX_OL_INDENT_LEVEL;
                else if (currentListTypeForMax === 'ul') maxIndentForBlock = MAX_UL_INDENT_LEVEL;
            } else if (targetBlockType === 'todo') {
                maxIndentForBlock = MAX_INDENT_LEVEL;
            } else if (!['p', 'toggle'].includes(targetBlockType)) {
                maxIndentForBlock = 0;
            }
            if (currentLevel < maxIndentForBlock) {
                const prevBlock = targetBlockForIndent.previousElementSibling?.closest('.editor-block');
                const isPrevBlockInSameContainer = !isInsideContainer || (prevBlock && prevBlock.parentElement === targetBlockForIndent.parentElement);
                const prevLevel = isPrevBlockInSameContainer ? parseInt(prevBlock?.dataset.indentLevel || '0', 10) : -1;
                if (!prevBlock || !isPrevBlockInSameContainer || prevLevel >= currentLevel || ['toggle', 'callout'].includes(prevBlock?.dataset.blockType)) {
                    newLevel = currentLevel + 1;
                    targetBlockForIndent.setAttribute('data-indent-level', String(newLevel));
                    indentChanged = true;
                } else {
                    if (targetBlockType === 'li' && prevBlock?.dataset?.blockType === 'li') {
                        if (!targetBlockForIndent.classList.contains('shake-marker')) {
                            targetBlockForIndent.classList.add('shake-marker');
                            setTimeout(() => targetBlockForIndent?.classList.remove('shake-marker'), 400);
                        }
                    }
                    indentChanged = false;
                }
            } else {
                indentChanged = false;
                if (['li', 'todo', 'p', 'toggle'].includes(targetBlockType)) {
                    showTemporaryErrorHighlight(targetBlockForIndent);
                }
            }
        }
        if (indentChanged) {
            requiresSave = true;
            if (['li', 'todo'].includes(targetBlockType)) {
                requiresListUpdate = true;
            }
            updateQuoteConnectionsAround(targetBlockForIndent);
            updatePlaceholderVisibility(targetBlockForIndent);
        }
        if (requiresSave) saveDocumentContent();
        if (requiresListUpdate) updateListAttributes();
        if (indentChanged || (e.shiftKey && currentLevel === 0 && ['li', 'todo'].includes(targetBlockType))) {
            requestAnimationFrame(() => {
                const potentiallyNewBlock = editorArea?.querySelector(`.editor-block[data-block-id="${blockId}"]`) || targetBlockForIndent;
                const elToFocus = getEditableContentElement(potentiallyNewBlock) || getToggleTitleElement(potentiallyNewBlock);
                if (elToFocus) focusAtStart(elToFocus);
            });
        }
        return true;
    } else if (range && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        if (!isCollapsed || e.altKey || e.shiftKey || e.metaKey || e.ctrlKey) {
            setLastCursorXPosition(null);
            return false;
        }

        e.preventDefault();
        const isMovingUp = e.key === 'ArrowUp';
        const selection = window.getSelection();
        if (!selection) return true;

        let lastX = getLastCursorXPosition();
        if (lastX === null) {
            lastX = getCursorClientX(range);
            setLastCursorXPosition(lastX);
        }

        const cursorRects = range.getClientRects();
        if (cursorRects.length === 0) {
            return true;
        }
        const currentRect = cursorRects[0];
        const lineHeight = currentRect.height || parseFloat(window.getComputedStyle(targetElement).lineHeight) || 18;
        const targetY = isMovingUp ? (currentRect.top - lineHeight / 2) : (currentRect.bottom + lineHeight / 2);

        const contentRect = targetElement.getBoundingClientRect();

        if ((!isMovingUp && targetY < contentRect.bottom) || (isMovingUp && targetY > contentRect.top)) {
            const newOffset = findOffsetForClientX(targetElement, lastX, targetY);
            if (newOffset !== null) {
                focusAt(targetElement, newOffset);
            }
        } else {
            let targetBlock = null;
            if (isToggleTitleFocused) {
                targetBlock = isMovingUp ? toggleBlock.previousElementSibling : (isToggleOpen ? toggleChildrenWrapper?.firstElementChild : toggleBlock.nextElementSibling);
            } else if (isInsideContainer) {
                const siblings = Array.from(parentContainer.children).filter(el => el.matches('.editor-block'));
                const currentIndex = siblings.indexOf(currentBlock);
                if (isMovingUp) {
                    if (currentIndex > 0) {
                        targetBlock = siblings[currentIndex - 1];
                    } else {
                        targetBlock = parentContainer.closest('.editor-block');
                    }
                } else {
                    if (currentIndex < siblings.length - 1) {
                        targetBlock = siblings[currentIndex + 1];
                    } else {
                        targetBlock = parentContainer.closest('.editor-block')?.nextElementSibling;
                    }
                }
            } else {
                targetBlock = isMovingUp ? currentBlock.previousElementSibling : currentBlock.nextElementSibling;
            }

            while (targetBlock && !targetBlock.matches('.editor-block')) {
                targetBlock = isMovingUp ? targetBlock.previousElementSibling : targetBlock.nextElementSibling;
            }

            if (targetBlock) {
                let targetContentElement = getEditableContentElement(targetBlock) || getToggleTitleElement(targetBlock);
                if (targetContentElement) {
                    const targetBlockRect = targetContentElement.getBoundingClientRect();
                    const targetBlockLineHeight = parseFloat(window.getComputedStyle(targetContentElement).lineHeight) || 18;
                    const targetYInNewBlock = isMovingUp ? targetBlockRect.bottom - (targetBlockLineHeight / 2) : targetBlockRect.top + (targetBlockLineHeight / 2);
                    const newOffsetInNewBlock = findOffsetForClientX(targetContentElement, lastX, targetYInNewBlock);

                    if (newOffsetInNewBlock !== null) {
                        focusAt(targetContentElement, newOffsetInNewBlock);
                    } else {
                        if (isMovingUp) {
                            focusAtEnd(targetContentElement);
                        } else {
                            focusAtStart(targetContentElement);
                        }
                    }
                }
            }
        }
        setSelectAllState(0);
        return true;
    } else if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        setSelectAllState(0);
        if (editorArea.classList.contains('is-initial-state')) {
            const editable = getEditableContentElement(currentBlock) || getToggleTitleElement(currentBlock);
            if (editable) {
                editorArea.classList.remove('is-initial-state');
                updatePlaceholderVisibility(currentBlock);
                requestAnimationFrame(() => focusAtStart(editable));
            }
            return true;
        }
        if (isInQuote && blockIsEmpty) {
            changeBlockType(currentBlock, 'p', null, {
                inQuote: false,
                indentLevel: 0
            });
            return true;
        }
        const rangeForSplit = range;
        let newBlockData = null;
        let contentBefore = '';
        let contentAfter = '';
        let focusTarget = null;
        let containerToInsert = parentContainer;
        let insertRef = currentBlock.nextSibling;
        let splitCurrentContent = true;
        let forceSave = false;
        let removeCurrentBlock = false;
        let focusTargetBlockIdAfterEnter = null;
        if (splitCurrentContent && !blockIsEmpty && rangeForSplit && !isCursorAtEndOfContent(rangeForSplit, targetElement)) {
            try {
                const postRange = rangeForSplit.cloneRange();
                postRange.selectNodeContents(targetElement);
                postRange.setStart(rangeForSplit.endContainer, rangeForSplit.endOffset);
                const postFragment = postRange.extractContents();
                const tempDivAfter = document.createElement('div');
                tempDivAfter.appendChild(postFragment);
                contentAfter = tempDivAfter.innerHTML;
                if (!rangeForSplit.collapsed) rangeForSplit.deleteContents();
                contentBefore = targetElement.innerHTML;
                targetElement.innerHTML = contentBefore;
            } catch (splitError) {
                contentBefore = targetElement.innerHTML;
                contentAfter = '';
            }
        } else if (!blockIsEmpty) {
            contentBefore = targetElement.innerHTML;
            contentAfter = '';
            if (rangeForSplit && !rangeForSplit.collapsed) {
                rangeForSplit.deleteContents();
                targetElement.innerHTML = rangeForSplit.commonAncestorContainer.innerHTML || rangeForSplit.commonAncestorContainer.textContent || '';
            }
        }
        let requiresListUpdate = false;
        const listType = currentBlock.dataset.listType;
        if (isToggleTitleFocused) {
            splitCurrentContent = false;
            let createdNewChild = false;
            const childrenWrapper = getToggleChildrenWrapperElement(toggleBlock);
            let firstChild = childrenWrapper?.querySelector(':scope > .editor-block:first-child');
            if (!firstChild && childrenWrapper) {
                const firstChildData = {
                    type: 'p',
                    html: ''
                };
                firstChild = createBlockElement(firstChildData);
                if (firstChild) {
                    childrenWrapper.appendChild(firstChild);
                    updatePlaceholderVisibility(firstChild);
                    forceSave = true;
                    updateQuoteConnectionsAround(firstChild);
                    createdNewChild = true;
                } else {
                    firstChild = null;
                }
            }
            let elementToFocusImmediately = null;
            if (firstChild) {
                elementToFocusImmediately = getEditableContentElement(firstChild);
            }
            if (createdNewChild && elementToFocusImmediately) {
                const newChildId = firstChild.dataset.blockId;
                if (newChildId) {
                    focusTargetBlockIdAfterEnter = newChildId;
                }
                focusTarget = null;
            } else if (elementToFocusImmediately) {
                focusTarget = elementToFocusImmediately;
            } else {
                focusTarget = targetElement;
            }
            if (!isToggleOpen) {
                toggleBlock.setAttribute('data-is-open', 'true');
                if (!forceSave) forceSave = true;
            }
            newBlockData = null;
        } else if (isInToggleWrapper || isInCalloutWrapper) {
            if (blockIsEmpty && (blockType === 'li' || blockType === 'todo')) {
                splitCurrentContent = false;
                if (currentIndentLevel > 0) {
                    const newLevel = currentIndentLevel - 1;
                    currentBlock.setAttribute('data-indent-level', String(newLevel));
                    if (newLevel === 0) currentBlock.removeAttribute('data-indent-level');
                    focusTarget = targetElement;
                    requestAnimationFrame(() => focusAtStart(focusTarget));
                    requiresListUpdate = true;
                    forceSave = true;
                    updateQuoteConnectionsAround(currentBlock);
                    updatePlaceholderVisibility(currentBlock);
                    newBlockData = null;
                } else {
                    changeBlockType(currentBlock, 'p', null, {
                        indentLevel: 0,
                        focus: true
                    });
                    newBlockData = null;
                    requiresListUpdate = false;
                    forceSave = false;
                }
            } else if (blockIsEmpty && blockType === 'p') {
                splitCurrentContent = false;
                if (isInToggleWrapper && !isToggleInsideCallout) {
                    removeCurrentBlock = true;
                    newBlockData = {
                        type: 'p',
                        html: '',
                        indentLevel: 0
                    };
                    if (!parentToggleBlock || !parentToggleBlock.parentNode) {
                        newBlockData = null;
                        removeCurrentBlock = false;
                        focusTarget = getEditableContentElement(currentBlock);
                        updatePlaceholderVisibility(currentBlock);
                    } else {
                        containerToInsert = parentToggleBlock.parentNode;
                        insertRef = parentToggleBlock.nextSibling;
                    }
                    requiresListUpdate = true;
                    forceSave = true;
                } else if (isInToggleWrapper && isToggleInsideCallout) {
                    splitCurrentContent = false;
                    removeCurrentBlock = true;
                    newBlockData = {
                        type: 'p',
                        html: '',
                        indentLevel: 0
                    };
                    if (!parentToggleBlock || !parentToggleBlock.parentNode) {
                        newBlockData = null;
                        removeCurrentBlock = false;
                        focusTarget = getEditableContentElement(currentBlock);
                        updatePlaceholderVisibility(currentBlock);
                    } else {
                        containerToInsert = parentToggleBlock.parentNode;
                        insertRef = parentToggleBlock.nextSibling;
                    }
                    requiresListUpdate = true;
                    forceSave = true;
                } else {
                    removeCurrentBlock = true;
                    newBlockData = {
                        type: 'p',
                        html: '',
                        indentLevel: 0
                    };
                    if (!parentCalloutBlock || !parentCalloutBlock.parentNode) {
                        newBlockData = null;
                        removeCurrentBlock = false;
                        focusTarget = getEditableContentElement(currentBlock);
                        updatePlaceholderVisibility(currentBlock);
                    } else {
                        containerToInsert = parentCalloutBlock.parentNode;
                        insertRef = parentCalloutBlock.nextSibling;
                    }
                    requiresListUpdate = true;
                    forceSave = true;
                }
            } else if (!blockIsEmpty) {
                let newBlockType = 'p';
                let newListType = null;
                let newCheckedState = undefined;
                if (blockType === 'li') {
                    newBlockType = 'li';
                    newListType = listType;
                }
                if (blockType === 'todo') {
                    newBlockType = 'todo';
                    newCheckedState = false;
                }
                let newIndentLevel = currentIndentLevel;
                newBlockData = {
                    type: newBlockType,
                    listType: newListType,
                    checked: newCheckedState,
                    html: contentAfter,
                    indentLevel: newIndentLevel,
                    inQuote: isInQuote
                };
                if (!newBlockData.listType) delete newBlockData.listType;
                if (newBlockData.checked === undefined) delete newBlockData.checked;
                if (!newBlockData.inQuote) delete newBlockData.inQuote;
                if (newBlockData.type !== 'p' && newBlockData.type !== 'li' && newBlockData.type !== 'todo') {
                    newBlockType = 'p';
                    newBlockData.type = 'p';
                    delete newBlockData.listType;
                    delete newBlockData.checked;
                }
                containerToInsert = parentContainer;
                insertRef = currentBlock.nextSibling;
                requiresListUpdate = true;
                forceSave = true;
            } else {
                newBlockData = {
                    type: 'p',
                    html: '',
                    indentLevel: 0
                };
                const parentContainerBlock = isInToggleWrapper ? parentToggleBlock : parentCalloutBlock;
                if (!parentContainerBlock || !parentContainerBlock.parentNode) {
                    newBlockData = null;
                } else {
                    containerToInsert = parentContainerBlock.parentNode;
                    insertRef = parentContainerBlock.nextSibling;
                }
                splitCurrentContent = false;
                const blockIsOnlyChild = currentBlock === parentContainer.querySelector(':scope > .editor-block:first-child') && currentBlock === parentContainer.querySelector(':scope > .editor-block:last-child');
                if (blockIsOnlyChild && newBlockData !== null) {
                    const contentEl = getEditableContentElement(currentBlock) || getToggleTitleElement(currentBlock);
                    if (contentEl) contentEl.innerHTML = '';
                    updatePlaceholderVisibility(currentBlock);
                    newBlockData = null;
                    containerToInsert = parentContainer;
                    insertRef = currentBlock.nextSibling;
                    focusTarget = contentEl;
                } else if (newBlockData !== null) {
                    if (currentBlock.parentNode) {
                        removeCurrentBlock = true;
                    }
                } else {
                    focusTarget = getEditableContentElement(currentBlock) || getToggleTitleElement(currentBlock);
                    updatePlaceholderVisibility(currentBlock);
                }
                requiresListUpdate = true;
                forceSave = true;
            }
        } else {
            if ((blockType === 'li' || blockType === 'todo') && blockIsEmpty) {
                if (currentIndentLevel > 0 && !isInQuote) {
                    const newLevel = currentIndentLevel - 1;
                    currentBlock.setAttribute('data-indent-level', String(newLevel));
                    if (newLevel === 0 && !['li', 'todo'].includes(blockType)) {
                        currentBlock.removeAttribute('data-indent-level');
                    } else if (newLevel === 0 && ['li', 'todo'].includes(blockType)) {
                        if (!currentBlock.hasAttribute('data-indent-level')) {
                            currentBlock.setAttribute('data-indent-level', '0');
                        }
                    }
                    newBlockData = null;
                    focusTarget = targetElement;
                    requestAnimationFrame(() => focusAtStart(focusTarget));
                    requiresListUpdate = true;
                    splitCurrentContent = false;
                    forceSave = true;
                    updateQuoteConnectionsAround(currentBlock);
                    updatePlaceholderVisibility(currentBlock);
                } else {
                    changeBlockType(currentBlock, 'p', null, {
                        inQuote: isInQuote,
                        indentLevel: 0,
                        focus: true
                    });
                    newBlockData = null;
                    requiresListUpdate = false;
                    splitCurrentContent = false;
                    forceSave = false;
                }
            } else if (blockType.startsWith('h')) {
                newBlockData = {
                    type: 'p',
                    html: contentAfter,
                    indentLevel: 0,
                    inQuote: false
                };
                requiresListUpdate = false;
                forceSave = true;
            } else if (blockType === 'quote' && !blockIsEmpty) {
                newBlockData = {
                    type: 'quote',
                    html: contentAfter,
                    inQuote: true
                };
                requiresListUpdate = false;
                forceSave = true;
            } else if (blockIsEmpty && blockType !== 'p' && !['li', 'todo', 'quote'].includes(blockType)) {
                changeBlockType(currentBlock, 'p', null, {
                    inQuote: isInQuote,
                    indentLevel: currentIndentLevel
                });
                newBlockData = null;
                requiresListUpdate = false;
                splitCurrentContent = false;
                forceSave = false;
            } else {
                let newBlockType = 'p';
                let newListType = null;
                let newCheckedState = undefined;
                let newIndentLevel = currentIndentLevel;
                let newInQuote = isInQuote;
                if (blockType === 'li') {
                    newBlockType = 'li';
                    newListType = listType;
                }
                if (blockType === 'todo') {
                    newBlockType = 'todo';
                    newCheckedState = false;
                }
                if (blockType === 'quote') {
                    newBlockType = 'quote';
                    newInQuote = true;
                }
                newBlockData = {
                    type: newBlockType,
                    listType: newListType,
                    checked: newCheckedState,
                    html: contentAfter,
                    indentLevel: newIndentLevel,
                    inQuote: newInQuote
                };
                if (!newBlockData.listType) delete newBlockData.listType;
                if (!newBlockData.inQuote) delete newBlockData.inQuote;
                if (newBlockData.indentLevel === 0 && !['li', 'todo', 'quote'].includes(newBlockData.type)) delete newBlockData.indentLevel;
                if (newBlockData.type !== 'todo') delete newBlockData.checked;
                requiresListUpdate = (newBlockType === 'li' || newBlockType === 'todo');
                forceSave = true;
            }
        }
        let newBlockElement = null;
        if (newBlockData) {
            newBlockData.id = getNextBlockIdAndIncrement();
            newBlockElement = createBlockElement(newBlockData);
            if (newBlockElement) {
                const isRefNodeValid = insertRef === null || containerToInsert?.contains(insertRef);
                const prevNodeForCheck = insertRef ? insertRef.previousSibling : (removeCurrentBlock ? null : currentBlock);
                const isPrevNodeValid = !prevNodeForCheck || containerToInsert?.contains(prevNodeForCheck);
                const isContainerValid = containerToInsert === editorArea || containerToInsert?.matches('.callout-content-wrapper, .toggle-children-wrapper') || containerToInsert?.parentElement === editorArea;
                if (containerToInsert && isContainerValid && (isRefNodeValid || isPrevNodeValid)) {
                    containerToInsert.insertBefore(newBlockElement, insertRef);
                    if (focusTarget === null && focusTargetBlockIdAfterEnter === null) {
                        focusTarget = getEditableContentElement(newBlockElement) || getToggleTitleElement(newBlockElement);
                    }
                    updateQuoteConnectionsAround(newBlockElement);
                    updatePlaceholderVisibility(newBlockElement);
                } else {
                    focusTarget = targetElement;
                    newBlockElement = null;
                    removeCurrentBlock = false;
                }
            } else {
                focusTarget = targetElement;
                removeCurrentBlock = false;
            }
        }
        if (removeCurrentBlock && currentBlock.parentNode) {
            const nextSiblingAfterRemove = currentBlock.nextElementSibling;
            const prevSiblingAfterRemove = currentBlock.previousElementSibling;
            currentBlock.remove();
            updateQuoteConnection(nextSiblingAfterRemove);
            if (prevSiblingAfterRemove) {
                updateQuoteConnectionsAround(prevSiblingAfterRemove);
            }
        } else if (!removeCurrentBlock && currentBlock && document.body.contains(currentBlock)) {
            updatePlaceholderVisibility(currentBlock);
        }
        if (focusTarget && focusTargetBlockIdAfterEnter === null) {
            requestAnimationFrame(() => {
                if (focusTarget && document.body.contains(focusTarget)) focusAtStart(focusTarget);
            });
        } else if (!blockIsEmpty && splitCurrentContent && !newBlockElement && focusTargetBlockIdAfterEnter === null) {
            requestAnimationFrame(() => {
                if (targetElement && document.body.contains(targetElement)) focusAtEnd(targetElement);
            });
        }
        if (focusTargetBlockIdAfterEnter) {
            const targetId = focusTargetBlockIdAfterEnter;
            setTimeout(() => {
                const block = editorArea?.querySelector(`.editor-block[data-block-id="${targetId}"]`);
                const content = block ? getEditableContentElement(block) : null;
                if (content && document.body.contains(content)) {
                    const styles = window.getComputedStyle(content);
                    if (styles.display !== 'none' && styles.visibility !== 'hidden' && content.offsetWidth > 0 && content.offsetHeight > 0) {
                        focusAtStart(content);
                    }
                }
            }, 100);
        }
        if (forceSave) saveDocumentContent();
        if (requiresListUpdate) updateListAttributes();
        return true;
    } else if (e.key === 'Backspace') {
        let focusTargetElement = null;
        let focusOffset = null;
        let focusAtEndFlag = false;
        if (getSelectedBlockIds().size > 1 && hasSelectedBlockId(blockId)) {
            e.preventDefault();
            return true;
        }
        if (getSelectedBlockIds().size === 1 && hasSelectedBlockId(blockId) && !targetElement.matches('[contenteditable="true"]')) {
            e.preventDefault();
            return true;
        }
        if (!isCollapsed) {
            setSelectAllState(0);
            debouncedSave();
            setTimeout(() => updatePlaceholderVisibility(currentBlock), 0);
            return false;
        }
        let cursorIsAtStartForBackspace = false;
        if (range) {
            try {
                cursorIsAtStartForBackspace = isCursorAtStartOfContent(range, targetElement);
            } catch (er) {}
        }
        if (cursorIsAtStartForBackspace) {
            e.preventDefault();
            let handled = true;
            let requiresListUpdate = false;
            let requiresSave = false;
            let checkInitialPlaceholderAfter = false;
            const isFirstChildInToggle = isInToggleWrapper && currentBlock === toggleChildrenWrapper?.querySelector(':scope > .editor-block:first-child');
            const isFirstChildInCallout = isInCalloutWrapper && currentBlock === calloutWrapper?.querySelector(':scope > .editor-block:first-child');
            if (blockIsEmpty && blockType === 'p' && isInToggleWrapper && isToggleInsideCallout) {
                const prevBlockInToggle = currentBlock.previousElementSibling?.closest('.editor-block');
                if (prevBlockInToggle) {
                    focusTargetElement = getEditableContentElement(prevBlockInToggle);
                    if (focusTargetElement) {
                        const blockAfterRemoved = currentBlock.nextElementSibling;
                        if (currentBlock.parentNode) currentBlock.remove();
                        focusAtEndFlag = true;
                        requiresSave = true;
                        requiresListUpdate = true;
                        updateQuoteConnection(blockAfterRemoved);
                        updatePlaceholderVisibility(prevBlockInToggle);
                        checkInitialPlaceholderAfter = true;
                    } else {
                        handled = false;
                    }
                } else {
                    focusTargetElement = getToggleTitleElement(parentToggleBlock);
                    if (focusTargetElement) {
                        const blockAfterRemoved = currentBlock.nextElementSibling;
                        if (currentBlock.parentNode) currentBlock.remove();
                        focusAtEndFlag = true;
                        requiresSave = true;
                        requiresListUpdate = true;
                        updateQuoteConnection(blockAfterRemoved);
                        if (toggleChildrenWrapper && toggleChildrenWrapper.children.length === 0) {}
                        checkInitialPlaceholderAfter = true;
                    } else {
                        handled = false;
                    }
                }
            } else if (isInQuote && blockIsEmpty) {
                const prevBlockQuote = currentBlock.previousElementSibling?.closest('.editor-block');
                if (prevBlockQuote && parentContainer && (!isInsideContainer || prevBlockQuote.parentElement === currentBlock.parentElement) && isQuoteBlock(prevBlockQuote)) {
                    const blockAfterRemoved = currentBlock.nextElementSibling;
                    if (currentBlock.parentNode) currentBlock.remove();
                    focusTargetElement = getEditableContentElement(prevBlockQuote) || getToggleTitleElement(prevBlockQuote);
                    focusAtEndFlag = true;
                    requiresSave = true;
                    requiresListUpdate = true;
                    updateQuoteConnection(blockAfterRemoved);
                    updatePlaceholderVisibility(prevBlockQuote);
                    checkInitialPlaceholderAfter = true;
                } else {
                    changeBlockType(currentBlock, 'p', null, {
                        inQuote: false,
                        indentLevel: 0
                    });
                    requiresSave = false;
                    requiresListUpdate = false;
                    handled = false;
                    checkInitialPlaceholderAfter = true;
                }
            } else if (isToggleTitleFocused) {
                changeBlockType(toggleBlock, 'p');
                requiresListUpdate = true;
                requiresSave = false;
                handled = false;
                checkInitialPlaceholderAfter = true;
            } else if (isInToggleWrapper && isFirstChildInToggle) {
                focusTargetElement = getToggleTitleElement(parentToggleBlock);
                if (focusTargetElement) {
                    if (blockIsEmpty) {
                        const blockAfterRemoved = currentBlock.nextElementSibling;
                        if (currentBlock.parentNode) currentBlock.remove();
                        requiresSave = true;
                        requiresListUpdate = true;
                        updateQuoteConnection(blockAfterRemoved);
                        if (toggleChildrenWrapper && toggleChildrenWrapper.children.length === 0) {
                            const pData = {
                                type: 'p',
                                html: ''
                            };
                            const pEl = createBlockElement(pData);
                            if (pEl) toggleChildrenWrapper.appendChild(pEl);
                            updatePlaceholderVisibility(pEl);
                            updateQuoteConnectionsAround(pEl);
                        }
                        checkInitialPlaceholderAfter = true;
                    }
                    focusAtEndFlag = true;
                } else {
                    handled = false;
                    showTemporaryErrorHighlight(currentBlock);
                }
            } else if (isInCalloutWrapper && isFirstChildInCallout) {
                if (blockIsEmpty) {
                    if (parentCalloutBlock) {
                        const nextFocusTarget = parentCalloutBlock.nextElementSibling;
                        changeBlockType(parentCalloutBlock, 'p');
                        requiresSave = false;
                        requiresListUpdate = true;
                        handled = false;
                        checkInitialPlaceholderAfter = true;
                        if (nextFocusTarget && nextFocusTarget.matches('.editor-block')) {
                            const content = getEditableContentElement(nextFocusTarget) || getToggleTitleElement(nextFocusTarget);
                            if (content) requestAnimationFrame(() => focusAtStart(content));
                        }
                    } else {
                        handled = false;
                        showTemporaryErrorHighlight(currentBlock);
                    }
                } else {
                    showTemporaryErrorHighlight(currentBlock);
                    handled = false;
                }
            } else if ((isInsideContainer || !isInQuote) && (blockType === 'li' || blockType === 'todo') && currentIndentLevel > 0) {
                let newLevel = Math.max(0, currentIndentLevel - 1);
                currentBlock.setAttribute('data-indent-level', String(newLevel));
                if (newLevel === 0) currentBlock.removeAttribute('data-indent-level');
                focusTargetElement = targetElement;
                focusAtEndFlag = false;
                requiresSave = true;
                requiresListUpdate = true;
                updateQuoteConnectionsAround(currentBlock);
                handled = true;
                updatePlaceholderVisibility(currentBlock);
            } else if (currentIndentLevel > 0 && !isInQuote && blockType !== 'quote' && ['p', 'toggle'].includes(blockType)) {
                let newLevel = Math.max(0, currentIndentLevel - 1);
                currentBlock.setAttribute('data-indent-level', String(newLevel));
                if (newLevel === 0) currentBlock.removeAttribute('data-indent-level');
                focusTargetElement = targetElement;
                focusAtEndFlag = false;
                requiresSave = true;
                requiresListUpdate = false;
                updateQuoteConnectionsAround(currentBlock);
                handled = true;
                updatePlaceholderVisibility(currentBlock);
            } else if ((!isInQuote || blockType === 'p') && (blockType === 'li' || blockType === 'todo') && currentIndentLevel === 0 && blockIsEmpty) {
                changeBlockType(currentBlock, 'p', null, {
                    inQuote: isInQuote,
                    indentLevel: 0,
                    focus: true
                });
                handled = true;
            } else {
                const prevBlock = currentBlock.previousElementSibling?.closest('.editor-block');
                const inCorrectContainer = parentContainer && prevBlock && prevBlock.parentElement === parentContainer;
                if (prevBlock && inCorrectContainer) {
                    const prevBlockType = prevBlock.dataset.blockType;
                    checkInitialPlaceholderAfter = true;
                    if (prevBlockType === 'toggle') {
                        if (blockIsEmpty) {
                            const blockAfterRemoved = currentBlock.nextElementSibling;
                            if (currentBlock.parentNode) currentBlock.remove();
                            focusTargetElement = getToggleTitleElement(prevBlock);
                            focusAtEndFlag = true;
                            requiresSave = true;
                            requiresListUpdate = true;
                            updateQuoteConnection(blockAfterRemoved);
                            updatePlaceholderVisibility(prevBlock);
                            handled = true;
                        } else {
                            const currentContent = targetElement.innerHTML;
                            const toggleTitle = getToggleTitleElement(prevBlock);
                            if (toggleTitle) {
                                focusTargetElement = toggleTitle;
                                focusOffset = calculateLength(toggleTitle);
                                toggleTitle.innerHTML += currentContent;
                                const blockAfterRemoved = currentBlock.nextElementSibling;
                                if (currentBlock.parentNode) currentBlock.remove();
                                focusAtEndFlag = false;
                                requiresSave = true;
                                requiresListUpdate = true;
                                updateQuoteConnection(blockAfterRemoved);
                                updatePlaceholderVisibility(prevBlock);
                                handled = true;
                            } else {
                                handled = false;
                            }
                        }
                    } else if (prevBlockType === 'callout') {
                        const firstChildInCallout = prevBlock.querySelector('.callout-content-wrapper > .editor-block:first-child');
                        const firstChildContent = firstChildInCallout ? getEditableContentElement(firstChildInCallout) : null;
                        if (blockIsEmpty && firstChildContent) {
                            const blockAfterRemoved = currentBlock.nextElementSibling;
                            if (currentBlock.parentNode) currentBlock.remove();
                            focusTargetElement = firstChildContent;
                            focusAtEndFlag = true;
                            requiresSave = true;
                            requiresListUpdate = true;
                            updateQuoteConnection(blockAfterRemoved);
                            updatePlaceholderVisibility(firstChildInCallout);
                            handled = true;
                        } else if (!blockIsEmpty && firstChildContent) {
                            const currentContent = targetElement.innerHTML;
                            focusTargetElement = firstChildContent;
                            focusOffset = calculateLength(firstChildContent);
                            firstChildContent.innerHTML += currentContent;
                            const blockAfterRemoved = currentBlock.nextElementSibling;
                            if (currentBlock.parentNode) currentBlock.remove();
                            focusAtEndFlag = false;
                            requiresSave = true;
                            requiresListUpdate = true;
                            updateQuoteConnection(blockAfterRemoved);
                            updatePlaceholderVisibility(firstChildInCallout);
                            handled = true;
                        } else {
                            handled = false;
                        }
                    } else {
                        const prevContentElement = getEditableContentElement(prevBlock);
                        if (prevContentElement) {
                            if (blockIsEmpty) {
                                if (currentBlock.parentNode) currentBlock.remove();
                                focusTargetElement = prevContentElement;
                                focusAtEndFlag = true;
                                requiresSave = true;
                                requiresListUpdate = true;
                                updatePlaceholderVisibility(prevBlock);
                                handled = true;
                            } else {
                                const currentContent = targetElement.innerHTML;
                                focusTargetElement = prevContentElement;
                                focusOffset = calculateLength(prevContentElement);
                                prevContentElement.innerHTML += currentContent;
                                const blockAfterRemoved = currentBlock.nextElementSibling;
                                if (currentBlock.parentNode) currentBlock.remove();
                                focusAtEndFlag = false;
                                requiresSave = true;
                                requiresListUpdate = true;
                                updateQuoteConnection(blockAfterRemoved);
                                updatePlaceholderVisibility(prevBlock);
                                handled = true;
                            }
                        } else {
                            handled = false;
                        }
                    }
                } else {
                    if (blockIsEmpty && !['p', 'toggle'].includes(blockType) && currentIndentLevel === 0 && !isInQuote) {
                        changeBlockType(currentBlock, 'p', null, {
                            inQuote: false,
                            indentLevel: 0
                        });
                        requiresSave = false;
                        requiresListUpdate = false;
                        handled = false;
                        checkInitialPlaceholderAfter = true;
                    } else {
                        handled = false;
                        checkInitialPlaceholderAfter = false;
                        if (blockIsEmpty) {} else showTemporaryErrorHighlight(currentBlock);
                    }
                }
            }
            if (handled) {
                if (requiresSave) saveDocumentContent();
                if (requiresListUpdate) updateListAttributes();
                if (focusTargetElement) {
                    requestAnimationFrame(() => {
                        if (document.body.contains(focusTargetElement)) {
                            if (focusAtEndFlag) {
                                focusAtEnd(focusTargetElement);
                            } else if (focusOffset !== null) {
                                focusAt(focusTargetElement, focusOffset);
                            } else {
                                focusAtStart(focusTargetElement);
                            }
                        }
                    });
                }
                setSelectAllState(0);
                return true;
            }
        } else {
            setSelectAllState(0);
            debouncedSave();
            setTimeout(() => updatePlaceholderVisibility(currentBlock), 0);
            return false;
        }
    } else if (e.key === ' ' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (handleInlineMarkdown(e)) {
            return true;
        }
        if (isToggleTitleFocused) {
            return false;
        }
        if (!isCollapsed) {
            return false;
        }
        const contentEditable = getEditableContentElement(currentBlock);
        if (!contentEditable) return false;

        let commandExecuted = false;
        let listNeedsUpdate = false;

        const checkAndTransform = (trigger, newType, newListType = null, options = {}) => {
            if (commandExecuted) return;
            const textBeforeCursor = range.startContainer.textContent.substring(0, range.startOffset);

            if (textBeforeCursor === trigger) {
                const tempRange = document.createRange();
                tempRange.selectNodeContents(contentEditable);
                tempRange.setEnd(range.startContainer, 0);

                if (tempRange.toString().trim() === '') {
                    e.preventDefault();

                    const deleteRange = document.createRange();
                    deleteRange.setStart(range.startContainer, 0);
                    deleteRange.setEnd(range.startContainer, trigger.length);
                    deleteRange.deleteContents();

                    const remainingHtml = contentEditable.innerHTML;
                    const newBlock = changeBlockType(currentBlock, newType, newListType, {
                        ...options,
                        html: remainingHtml,
                        inQuote: options.inQuote ?? isInQuote,
                        indentLevel: options.indentLevel ?? currentIndentLevel
                    });

                    if (newBlock) {
                        const newContentEl = getEditableContentElement(newBlock);
                        if (newContentEl) {
                            requestAnimationFrame(() => focusAtStart(newContentEl));
                        }
                    }

                    commandExecuted = true;
                    listNeedsUpdate = ['li', 'todo', 'quote', 'toggle', 'callout'].includes(newType);
                }
            }
        };

        if (blockType === 'p' && !isInQuote) {
            checkAndTransform('###', 'h3');
            checkAndTransform('##', 'h2');
            checkAndTransform('#', 'h1');
            checkAndTransform('1.', 'li', 'ol');
            checkAndTransform('*', 'li', 'ul');
            checkAndTransform('-', 'li', 'ul');
            checkAndTransform('[]', 'todo');
            checkAndTransform('[ ]', 'todo');
            checkAndTransform('"', 'quote');
            checkAndTransform('”', 'quote');
            checkAndTransform('>', 'toggle');
            checkAndTransform('!', 'callout');
        }
        if (commandExecuted) {
            setSelectAllState(0);
            if (listNeedsUpdate) updateListAttributes();
            return true;
        }
    }

    return false;
}