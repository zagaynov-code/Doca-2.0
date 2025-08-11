import { editorArea } from './domElements.js';
import {
    getSelectedBlockIds,
    addSelectedBlockId,
    removeSelectedBlockId,
    clearSelectedBlockIds as clearSelectionStateData,
    setSelectionAnchorId,
    setSelectionFocusId,
    getSelectionAnchorId,
    getSelectionFocusId,
    setSelectAllState,
    hasSelectedBlockId
} from './state.js';
import { getBlockElement, getEditableContentElement, getToggleTitleElement, getBlockParentContainer } from './blockUtils.js';
import { saveDocumentContent, debouncedSave } from './documentManager.js';
import { createBlockElement } from './blockFactory.js';
import { hideMenu as hideTextContextMenu } from './textContextMenuController.js';
import { hideHandleContextMenu } from './handleContextMenuController.js';
import { updateListAttributes } from './listManager.js';
import { updateAllQuoteConnections, updateQuoteConnectionsAround, updateQuoteConnection } from './quoteManager.js';

let isMouseSelectingText = false;
let areaSelectionStartCoords = { x: 0, y: 0 };
let selectionRectangle = null;
let lastShiftSelectedBlockId = null;

let selectionStartPoint = null;

function getPositionFromPoint(x, y) {
    if (document.caretPositionFromPoint) {
        const point = document.caretPositionFromPoint(x, y);
        if (point) {
            return { node: point.offsetNode, offset: point.offset };
        }
    } else if (document.caretRangeFromPoint) {
        const range = document.caretRangeFromPoint(x, y);
        if (range) {
            return { node: range.startContainer, offset: range.startOffset };
        }
    }
    return null;
}

export function getAllBlocksRecursive(parentElement = editorArea) {
    const blocks = [];
    if (!parentElement) return blocks;
    const children = Array.from(parentElement.children);
    for (const child of children) {
        if (child.matches('.editor-block')) {
            blocks.push(child);
            const blockType = child.dataset.blockType;
            if (blockType === 'toggle') {
                const toggleChildrenWrapper = child.querySelector('.toggle-children-wrapper');
                if (toggleChildrenWrapper) {
                    blocks.push(...getAllBlocksRecursive(toggleChildrenWrapper));
                }
            } else if (blockType === 'callout') {
                const calloutContentWrapper = child.querySelector('.callout-content-wrapper');
                if (calloutContentWrapper) {
                    blocks.push(...getAllBlocksRecursive(calloutContentWrapper));
                }
            }
        }
    }
    return blocks;
}

export function updateSelectionVisuals() {
    const allBlocksInEditor = getAllBlocksRecursive(editorArea);
    const currentSelectedIds = getSelectedBlockIds();
    allBlocksInEditor.forEach(block => {
        if (currentSelectedIds.has(block.dataset.blockId)) {
            block.classList.add('block-selected');
        } else {
            block.classList.remove('block-selected');
        }
    });
}

export function clearBlockSelection(options = { saveState: true, updateVisuals: true }) {
    if (options.saveState) {
        clearSelectionStateData();
        setSelectionAnchorId(null);
        setSelectionFocusId(null);
        lastShiftSelectedBlockId = null;
    }
    if (options.updateVisuals) {
        updateSelectionVisuals();
    }
}

export function getBlockIdsInOrder(parentElement = editorArea) {
    return getAllBlocksRecursive(parentElement).map(block => block.dataset.blockId).filter(id => id);
}


export function handleBlockCmdCtrlClick(event) {
    event.preventDefault();
    event.stopPropagation();
    hideTextContextMenu();
    hideHandleContextMenu();

    const clickedBlockElement = this;
    const blockId = clickedBlockElement.dataset.blockId;
    if (!blockId) {
        return;
    }

    const selectedIds = getSelectedBlockIds();
    const anchorId = getSelectionAnchorId();
    const parentOfClicked = getBlockParentContainer(clickedBlockElement);

    if (event.shiftKey && anchorId) {
        const anchorElement = editorArea.querySelector(`.editor-block[data-block-id="${anchorId}"]`);
        const parentOfAnchor = anchorElement ? getBlockParentContainer(anchorElement) : null;

        if (anchorElement && parentOfAnchor === parentOfClicked && parentOfClicked) {
            clearSelectionStateData();
            const allSiblingIds = getBlockIdsInOrder(parentOfClicked);
            const anchorIndex = allSiblingIds.indexOf(anchorId);
            const currentIndex = allSiblingIds.indexOf(blockId);

            if (anchorIndex !== -1 && currentIndex !== -1) {
                const start = Math.min(anchorIndex, currentIndex);
                const end = Math.max(anchorIndex, currentIndex);
                for (let i = start; i <= end; i++) {
                    if (allSiblingIds[i]) addSelectedBlockId(allSiblingIds[i]);
                }
                setSelectionFocusId(blockId);
                setSelectionAnchorId(anchorId);
            } else {
                addSelectedBlockId(blockId);
                setSelectionAnchorId(blockId);
                setSelectionFocusId(blockId);
            }
        } else {
            clearSelectionStateData();
            addSelectedBlockId(blockId);
            setSelectionAnchorId(blockId);
            setSelectionFocusId(blockId);
        }
    } else {
        if (selectedIds.has(blockId)) {
            if (event.metaKey || event.ctrlKey) {
                if (selectedIds.size > 1) {
                    removeSelectedBlockId(blockId);
                    if (anchorId === blockId) {
                        const remainingIds = Array.from(selectedIds);
                        const newAnchor = remainingIds.length > 0 ? remainingIds[0] : null;
                        setSelectionAnchorId(newAnchor);
                        if (!newAnchor) setSelectionFocusId(null);
                    }
                    if (getSelectionFocusId() === blockId) {
                        const remainingIds = Array.from(selectedIds);
                        const newFocus = remainingIds.length > 0 ? remainingIds[remainingIds.length - 1] : null;
                        setSelectionFocusId(newFocus);
                    }
                    if (selectedIds.size === 0) {
                        setSelectionAnchorId(null);
                        setSelectionFocusId(null);
                    }
                }
            } else {
                clearSelectionStateData();
                addSelectedBlockId(blockId);
                setSelectionAnchorId(blockId);
                setSelectionFocusId(blockId);
            }
        } else {
            if (!event.metaKey && !event.ctrlKey) {
                clearSelectionStateData();
            }
            addSelectedBlockId(blockId);
            setSelectionAnchorId(blockId);
            setSelectionFocusId(blockId);
        }
    }
    updateSelectionVisuals();
    setSelectAllState(0);
}


export function startTextSelection(event) {
    const target = event.target;
    if (event.button !== 0 || target.closest('.drag-handle')) {
        return;
    }

    const editable = target.closest('[contenteditable="true"]');
    if (!editable || !editorArea.contains(editable)) {
        return;
    }

    const selection = window.getSelection();
    if (!selection) return;

    const startPoint = getPositionFromPoint(event.clientX, event.clientY);
    if (startPoint) {
        selection.collapse(startPoint.node, startPoint.offset);
    }

    clearBlockSelection();
    isMouseSelectingText = true;

    document.addEventListener('mousemove', updateTextSelection);
    document.addEventListener('mouseup', endTextSelection, { once: true });
}

function updateTextSelection(event) {
    if (!isMouseSelectingText) return;

    const selection = window.getSelection();
    if (!selection) return;

    const currentPoint = getPositionFromPoint(event.clientX, event.clientY);
    if (!currentPoint || !currentPoint.node) return;

    try {
        selection.extend(currentPoint.node, currentPoint.offset);
    } catch (e) {
        console.error("Error extending text selection:", e);
    }
}

function endTextSelection() {
    isMouseSelectingText = false;
    document.removeEventListener('mousemove', updateTextSelection);
}

function initializeAreaSelection() {
    editorArea.addEventListener('mousedown', (e) => {
        if (e.target === editorArea || e.target.classList.contains('main-content')) {
            isMouseSelectingText = true;
            areaSelectionStartCoords = { x: e.clientX, y: e.clientY };
            if (!selectionRectangle) {
                selectionRectangle = document.createElement('div');
                selectionRectangle.id = 'selection-rectangle';
                document.body.appendChild(selectionRectangle);
            }
            selectionRectangle.style.left = `${e.clientX}px`;
            selectionRectangle.style.top = `${e.clientY}px`;
            selectionRectangle.style.width = '0px';
            selectionRectangle.style.height = '0px';
            selectionRectangle.style.display = 'block';
            if (!e.shiftKey && !e.metaKey && !e.ctrlKey) {
                clearBlockSelection();
            }
            e.preventDefault();

            document.addEventListener('mousemove', handleAreaSelectionMove);
            document.addEventListener('mouseup', handleAreaSelectionEnd, { once: true });
        }
    });
}

function handleAreaSelectionMove(e) {
    if (!isMouseSelectingText || !selectionRectangle) return;

    const currentX = e.clientX;
    const currentY = e.clientY;
    const left = Math.min(currentX, areaSelectionStartCoords.x);
    const top = Math.min(currentY, areaSelectionStartCoords.y);
    const width = Math.abs(currentX - areaSelectionStartCoords.x);
    const height = Math.abs(currentY - areaSelectionStartCoords.y);

    selectionRectangle.style.left = `${left}px`;
    selectionRectangle.style.top = `${top}px`;
    selectionRectangle.style.width = `${width}px`;
    selectionRectangle.style.height = `${height}px`;

    const rectBounds = selectionRectangle.getBoundingClientRect();
    const allEditorBlocks = getAllBlocksRecursive(editorArea);
    let currentAnchor = getSelectionAnchorId();
    let hasChangedSelection = false;

    allEditorBlocks.forEach(block => {
        const blockRect = block.getBoundingClientRect();
        const blockId = block.dataset.blockId;
        if (!blockId) return;

        const isIntersecting = !(
            rectBounds.right < blockRect.left ||
            rectBounds.left > blockRect.right ||
            rectBounds.bottom < blockRect.top ||
            rectBounds.top > blockRect.bottom
        );

        if (isIntersecting) {
            if (!hasSelectedBlockId(blockId)) {
                addSelectedBlockId(blockId);
                if (!currentAnchor) {
                    setSelectionAnchorId(blockId);
                    currentAnchor = blockId;
                }
                setSelectionFocusId(blockId);
                hasChangedSelection = true;
            }
        } else {
            if (hasSelectedBlockId(blockId)) {
                removeSelectedBlockId(blockId);
                if (currentAnchor === blockId) {
                    const remainingIds = Array.from(getSelectedBlockIds());
                    const newAnchor = remainingIds.length > 0 ? remainingIds[0] : null;
                    setSelectionAnchorId(newAnchor);
                    currentAnchor = newAnchor;
                }
                if (getSelectionFocusId() === blockId) {
                    const remainingIds = Array.from(getSelectedBlockIds());
                    setSelectionFocusId(remainingIds.length > 0 ? remainingIds[remainingIds.length - 1] : null);
                }
                hasChangedSelection = true;
            }
        }
    });
    if(hasChangedSelection) updateSelectionVisuals();
}

function handleAreaSelectionEnd() {
    isMouseSelectingText = false;
    if (selectionRectangle) {
        selectionRectangle.style.display = 'none';
    }
    if (getSelectedBlockIds().size === 0) {
        setSelectionAnchorId(null);
        setSelectionFocusId(null);
    }
    setSelectAllState(0);
    document.removeEventListener('mousemove', handleAreaSelectionMove);
}


export function moveSelectedBlocks(direction) {
    const selectedIdsSet = getSelectedBlockIds();
    if (selectedIdsSet.size === 0) return;

    const selectedBlockElements = Array.from(selectedIdsSet)
        .map(id => editorArea.querySelector(`.editor-block[data-block-id="${id}"]`))
        .filter(el => el && el.parentNode);

    if (selectedBlockElements.length === 0) return;

    const commonParent = selectedBlockElements[0].parentNode;
    const allHaveSameParent = selectedBlockElements.every(el => el.parentNode === commonParent && el.matches('.editor-block'));

    if (!commonParent || !allHaveSameParent || commonParent === document.body || commonParent === document.documentElement) {
        return;
    }

    const allSiblings = Array.from(commonParent.children).filter(child => child.matches('.editor-block'));
    selectedBlockElements.sort((a, b) => allSiblings.indexOf(a) - allSiblings.indexOf(b));
    if (selectedBlockElements.length === 0) return;

    const fragment = document.createDocumentFragment();
    selectedBlockElements.forEach(block => fragment.appendChild(block));

    let referenceNode = null;

    if (direction === -1) {
        const firstSelectedBlock = selectedBlockElements[0];
        const originalIndexOfFirstSelected = allSiblings.indexOf(firstSelectedBlock);

        if (originalIndexOfFirstSelected === 0) {
            if (allSiblings.length > 0) {
                 commonParent.insertBefore(fragment, allSiblings[0]);
            } else {
                 commonParent.appendChild(fragment);
            }
            return;
        }
        referenceNode = allSiblings[originalIndexOfFirstSelected - 1];
    } else {
        const lastSelectedBlock = selectedBlockElements[selectedBlockElements.length - 1];
        const originalIndexOfLastSelected = allSiblings.indexOf(lastSelectedBlock);

        if (originalIndexOfLastSelected === allSiblings.length - 1) {
            commonParent.appendChild(fragment);
            return;
        }
        if (originalIndexOfLastSelected + 2 < allSiblings.length) {
            referenceNode = allSiblings[originalIndexOfLastSelected + 2];
        } else {
            referenceNode = null;
        }
    }

    if (referenceNode) {
        commonParent.insertBefore(fragment, referenceNode);
    } else {
        commonParent.appendChild(fragment);
    }

    const newOrderedSelectedIds = selectedBlockElements.map(el => el.dataset.blockId);
    if (newOrderedSelectedIds.length > 0) {
        setSelectionAnchorId(newOrderedSelectedIds[0]);
        setSelectionFocusId(newOrderedSelectedIds[newOrderedSelectedIds.length - 1]);
    }

    updateSelectionVisuals();
    updateAllQuoteConnections();
    updateListAttributes();
    debouncedSave();
}


export { isMouseSelectingText };

export function initializeSelectionManager() {
    initializeAreaSelection();
}