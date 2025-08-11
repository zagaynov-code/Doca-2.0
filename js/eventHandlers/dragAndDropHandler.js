// js/eventHandlers/dragAndDropHandler.js
import { editorArea, mainContent } from '../domElements.js';
import {
    getSelectedBlockIds, hasSelectedBlockId, addSelectedBlockId, clearSelectedBlockIds as clearSelectionStateData,
    setSelectionAnchorId, setSelectionFocusId
} from '../state.js';
import { getBlockIdsInOrder, updateSelectionVisuals } from '../selectionManager.js';
import { saveDocumentContent } from '../documentManager.js';
import { updateListAttributes } from '../listManager.js';
import { updateAllQuoteConnections, updateQuoteConnection, updateQuoteConnectionsAround } from '../quoteManager.js';
import { changeBlockType } from '../blockFormatter.js';
import { getBlockParentContainer, getEditableContentElement, getToggleChildrenWrapperElement } from '../blockUtils.js';
import { NESTED_BLOCK_INDENT_STEP, MAX_INDENT_LEVEL } from '../config.js';

let isDragging = false;
let potentialDrag = false;
let dragStartThresholdMet = false;
let draggedBlockIds = new Set();
let sourceBlock = null;
let draggedElements = [];
let ghostElement = null;
let dropIndicator = null;
let startX = 0;
let startY = 0;
let currentDropTarget = {
    beforeBlock: null, indentLevel: 0, parentContainer: null, isInsideContainer: false,
    indicatorType: 1, contextBlockType: 'p', explicitIndent: false,
    zoneType: null, baseBlock: null, draggedBlockType: 'p'
};
let scrollInterval = null;
let lastClientY = 0;
let highlightedListSequence = { parent: null, children: [] };
const HIGHLIGHT_PARENT_CLASS = 'list-highlight-parent';
const HIGHLIGHT_CHILD_CLASS = 'list-highlight-child';
const LAST_HIGHLIGHT_CHILD_CLASS = 'last-highlight-child';
const HIGHLIGHT_OFFSET_VAR = '--highlight-offset-left';

const GHOST_OPACITY = 0.6;
const INDICATOR_HEIGHT = 4;
const DROP_ZONE_HEIGHT_RATIO = 0.45;
const CONTAINER_INNER_DROP_ZONE_RATIO = 0.45;
const MIN_DROP_ZONE_HEIGHT = 15;
const CONTAINER_EDGE_THRESHOLD = 10;
const INDENT_DETECTION_THRESHOLD = NESTED_BLOCK_INDENT_STEP * 0.75;
const DECREASE_INDENT_THRESHOLD_MULTIPLIER = 1.5;
const SCROLL_ZONE_HEIGHT = 50;
const SCROLL_STEP = 15;
const LIST_ITEM_BASE_TEXT_PADDING_PX = 27;
const GHOST_OFFSET_X = 10;
const GHOST_OFFSET_Y = 10;
const LEVEL_1_INDICATOR_ADJUSTMENT_PX = -27;
const LEVEL_2_INDICATOR_ADJUSTMENT_PX = -26;
const DRAG_START_DISTANCE_THRESHOLD = 5;

function createDropIndicator() { if (!dropIndicator) { dropIndicator = document.createElement('div'); dropIndicator.className = 'drop-indicator'; dropIndicator.style.position = 'absolute'; dropIndicator.style.height = `var(--drop-indicator-height, ${INDICATOR_HEIGHT}px)`; dropIndicator.style.pointerEvents = 'none'; dropIndicator.style.zIndex = '100'; dropIndicator.style.display = 'none'; dropIndicator.style.setProperty('--indent-size-l1', '0px'); dropIndicator.style.setProperty('--indent-size-l2', '0px'); document.body.appendChild(dropIndicator); } }
function createGhostElement(blocksToDrag, event) { if (ghostElement) ghostElement.remove(); ghostElement = document.createElement('div'); ghostElement.style.position = 'absolute'; ghostElement.style.pointerEvents = 'none'; ghostElement.style.zIndex = '1000'; ghostElement.style.opacity = '0'; let maxWidth = 0; blocksToDrag.forEach(block => { if (block.offsetWidth > maxWidth) maxWidth = block.offsetWidth; }); ghostElement.style.width = `${maxWidth || 300}px`; blocksToDrag.forEach(block => { const clone = block.cloneNode(true); clone.classList.remove('block-selected', 'handle-visible', 'dragging'); clone.classList.add('dragging-clone'); clone.style.marginLeft = getComputedStyle(block).marginLeft; clone.style.marginBottom = getComputedStyle(block).marginBottom; clone.style.width = '100%'; ghostElement.appendChild(clone); }); document.body.appendChild(ghostElement); requestAnimationFrame(() => { if (!ghostElement) return; try { const initialGhostLeft = event.clientX + GHOST_OFFSET_X; const initialGhostTop = event.clientY + GHOST_OFFSET_Y; ghostElement.style.left = `${initialGhostLeft}px`; ghostElement.style.top = `${initialGhostTop}px`; ghostElement.style.opacity = String(GHOST_OPACITY); } catch(e) { ghostElement.style.left = `0px`; ghostElement.style.top = `${event.clientY - 30}px`; ghostElement.style.opacity = String(GHOST_OPACITY); } }); }
function updateDragGhost(clientX, clientY) { if (ghostElement) { ghostElement.style.left = `${clientX + GHOST_OFFSET_X}px`; ghostElement.style.top = `${clientY + GHOST_OFFSET_Y}px`; ghostElement.style.transform = ''; } }
function getBlocksToDrag(clickedBlock) { const clickedBlockId = clickedBlock.dataset.blockId; const currentSelectedIds = getSelectedBlockIds(); let blockElementsToDrag = []; const isNested = clickedBlock.parentElement !== editorArea; if (!isNested && currentSelectedIds.size > 0 && currentSelectedIds.has(clickedBlockId)) { draggedBlockIds = new Set(currentSelectedIds); const orderedIds = getBlockIdsInOrder(); orderedIds.forEach(id => { if (draggedBlockIds.has(id)) { const blockEl = editorArea?.querySelector(`:scope > .editor-block[data-block-id="${id}"]`); if (blockEl) { blockElementsToDrag.push(blockEl); } else { draggedBlockIds.delete(id); } } }); if (blockElementsToDrag.length === 0) { draggedBlockIds = new Set([clickedBlockId]); blockElementsToDrag = [clickedBlock]; clearSelectionStateData(); updateSelectionVisuals(); } else { setSelectionAnchorId(blockElementsToDrag[0]?.dataset.blockId || null); setSelectionFocusId(blockElementsToDrag[blockElementsToDrag.length - 1]?.dataset.blockId || null); } } else { draggedBlockIds = new Set([clickedBlockId]); blockElementsToDrag = [clickedBlock]; if (currentSelectedIds.size > 0) { clearSelectionStateData(); updateSelectionVisuals(); } } return blockElementsToDrag; }

function startScrolling(direction) { if (scrollInterval) clearInterval(scrollInterval); scrollInterval = setInterval(() => { if (!isDragging || !mainContent) { stopScrolling(); return; } const currentDraggedType = sourceBlock?.dataset?.blockType || 'p'; mainContent.scrollTop += direction * SCROLL_STEP; findDropTargetAndShowIndicator(startX, lastClientY, currentDraggedType); }, 30); }
function stopScrolling() { if (scrollInterval) { clearInterval(scrollInterval); scrollInterval = null; } }
function checkAndHandleScrolling(clientY) { if (!mainContent) return; const containerRect = mainContent.getBoundingClientRect(); if (clientY < containerRect.top + SCROLL_ZONE_HEIGHT) { if (mainContent.scrollTop > 0) startScrolling(-1); else stopScrolling(); } else if (clientY > containerRect.bottom - SCROLL_ZONE_HEIGHT) { if (mainContent.scrollHeight > mainContent.scrollTop + mainContent.clientHeight) startScrolling(1); else stopScrolling(); } else { stopScrolling(); } }

function findListSequenceNearBlock(block) { if (!block || !block.matches('.editor-block[data-block-type="li"], .editor-block[data-block-type="todo"]')) { return { parent: null, children: [] }; } const currentIndent = parseInt(block.dataset.indentLevel || '0', 10); if (currentIndent === 0) { return { parent: null, children: [] }; } const expectedParentIndent = currentIndent - 1; let parentBlock = null; let sibling = block.previousElementSibling; while (sibling) { if (sibling.matches('.editor-block')) { const siblingIndent = parseInt(sibling.dataset.indentLevel || '0', 10); if (siblingIndent === expectedParentIndent) { parentBlock = sibling; break; } else if (siblingIndent < expectedParentIndent) { break; } } sibling = sibling.previousElementSibling; } if (!parentBlock) { return { parent: null, children: [] }; } const children = []; sibling = parentBlock.nextElementSibling; while (sibling) { if (sibling.matches('.editor-block')) { const siblingIndent = parseInt(sibling.dataset.indentLevel || '0', 10); if (siblingIndent === currentIndent) { children.push(sibling); } else if (siblingIndent < currentIndent) { break; } } sibling = sibling.nextElementSibling; } return { parent: parentBlock, children: children }; }
function clearListHighlight() { if (highlightedListSequence.parent) { highlightedListSequence.parent.classList.remove(HIGHLIGHT_PARENT_CLASS, LAST_HIGHLIGHT_CHILD_CLASS); highlightedListSequence.parent.style.removeProperty(HIGHLIGHT_OFFSET_VAR); } highlightedListSequence.children.forEach(child => { child.classList.remove(HIGHLIGHT_CHILD_CLASS, LAST_HIGHLIGHT_CHILD_CLASS); child.style.removeProperty(HIGHLIGHT_OFFSET_VAR); }); highlightedListSequence = { parent: null, children: [] }; }
function applyListHighlight(sequence) { if (!sequence || !sequence.parent) return; clearListHighlight(); const parentBlock = sequence.parent; const children = sequence.children || []; const setHighlightOffset = (block, parentBlockForContext) => { const indentLevel = parseInt(block.dataset.indentLevel || '0', 10); let levelDeltaForOffset = 0; if (parentBlockForContext) { const parentIndentLevel = parseInt(parentBlockForContext.dataset.indentLevel || '0', 10); levelDeltaForOffset = indentLevel - parentIndentLevel; } else { levelDeltaForOffset = 0; } const offsetLeft = -1 * levelDeltaForOffset * NESTED_BLOCK_INDENT_STEP; block.style.setProperty(HIGHLIGHT_OFFSET_VAR, `${offsetLeft}px`); }; parentBlock.classList.add(HIGHLIGHT_PARENT_CLASS); setHighlightOffset(parentBlock, null); children.forEach(child => { child.classList.add(HIGHLIGHT_CHILD_CLASS); setHighlightOffset(child, parentBlock); }); const lastElement = children.length > 0 ? children[children.length - 1] : parentBlock; if (lastElement) { lastElement.classList.add(LAST_HIGHLIGHT_CHILD_CLASS); } highlightedListSequence = sequence; }

function handleDragStart(event) {
    const handle = event.target.closest('.drag-handle');
    if (!handle || event.button !== 0) {
        return;
    }
    sourceBlock = handle.closest('.editor-block');
    if (!sourceBlock) {
        return;
    }
    event.preventDefault();
    potentialDrag = true;
    dragStartThresholdMet = false;
    isDragging = false;
    startX = event.clientX;
    startY = event.clientY;
    lastClientY = event.clientY;
    draggedElements = getBlocksToDrag(sourceBlock);
    if (draggedElements.length === 0) {
        potentialDrag = false;
        return;
    }
    document.addEventListener('mousemove', handleDragMove);
    document.addEventListener('mouseup', handleDragEnd);
}

function handleDragMove(event) {
    if (!potentialDrag && !isDragging) {
        return;
    }
    event.preventDefault();
    lastClientY = event.clientY;
    if (potentialDrag && !dragStartThresholdMet) {
        const deltaX = event.clientX - startX;
        const deltaY = event.clientY - startY;
        const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
        if (distance >= DRAG_START_DISTANCE_THRESHOLD) {
            dragStartThresholdMet = true;
            isDragging = true;
            potentialDrag = false;
            createGhostElement(draggedElements, event);
            createDropIndicator();
            draggedElements.forEach(block => block.classList.add('dragging'));
            document.body.style.userSelect = 'none';
            document.body.classList.add('user-is-dragging');
            const currentDraggedType = sourceBlock?.dataset?.blockType || 'p';
            findDropTargetAndShowIndicator(event.clientX, event.clientY, currentDraggedType);
            checkAndHandleScrolling(event.clientY);
        }
        return;
    }
    if (isDragging) {
        updateDragGhost(event.clientX, event.clientY);
        const currentDraggedType = sourceBlock?.dataset?.blockType || 'p';
        findDropTargetAndShowIndicator(event.clientX, event.clientY, currentDraggedType);
        checkAndHandleScrolling(event.clientY);
    }
}

function handleDragEnd(event) {
    const wasDragging = isDragging;
    isDragging = false;
    potentialDrag = false;
    dragStartThresholdMet = false;
    stopScrolling();
    clearListHighlight();
    document.removeEventListener('mousemove', handleDragMove);
    document.removeEventListener('mouseup', handleDragEnd);
    document.body.style.userSelect = '';
    document.body.classList.remove('user-is-dragging');
    if (ghostElement) { ghostElement.remove(); ghostElement = null; }
    if (dropIndicator) { dropIndicator.style.display = 'none'; }
    draggedElements.forEach(block => block?.classList.remove('dragging'));
    if (wasDragging) {
        const dropTargetInfo = getFinalDropTarget();
        let movedSuccessfully = false;
        let allowMove = true;
        if (dropTargetInfo && dropTargetInfo.parentContainer) {
            if (allowMove) {
                movedSuccessfully = moveBlocksToTarget(dropTargetInfo, draggedBlockIds);
            } else {
                movedSuccessfully = false;
            }
        } else {
             allowMove = false;
        }
        if (movedSuccessfully) {
             setTimeout(() => {
                saveDocumentContent();
                updateListAttributes();
                updateAllQuoteConnections();
            }, 0);
        }
    }
    draggedBlockIds.clear();
    sourceBlock = null;
    draggedElements = [];
    currentDropTarget = { beforeBlock: null, indentLevel: 0, parentContainer: null, isInsideContainer: false, indicatorType: 1, contextBlockType: 'p', explicitIndent: false, zoneType: null, baseBlock: null, draggedBlockType: 'p' };
}

function canIncreaseIndent(contextBlock) { if (!contextBlock) return false; const contextType = contextBlock.dataset.blockType || 'p'; return ['p', 'li', 'todo'].includes(contextType) && !contextBlock.hasAttribute('data-in-quote'); }
function getListContext(beforeBlock, parentContainer) { const blockToCheckBefore = beforeBlock ? beforeBlock.previousElementSibling?.closest('.editor-block') : parentContainer.lastElementChild?.closest('.editor-block'); const blockToCheckAfter = beforeBlock?.closest('.editor-block'); let context = { isList: false, listType: null, listLevel: -1, blockType: 'p' }; const checkBlock = (block) => { if (block && ['li', 'todo'].includes(block.dataset.blockType)) { return { isList: true, listType: block.dataset.listType || (block.dataset.blockType === 'li' ? 'ul' : null), listLevel: parseInt(block.dataset.indentLevel || '0', 10), blockType: block.dataset.blockType }; } return { isList: false, listType: null, listLevel: -1, blockType: block?.dataset.blockType || 'p' }; }; const contextBefore = checkBlock(blockToCheckBefore); const contextAfter = checkBlock(blockToCheckAfter); if (contextBefore.isList && contextAfter.isList && contextBefore.blockType === contextAfter.blockType && contextBefore.listLevel === contextAfter.listLevel && contextBefore.listType === contextAfter.listType) { return contextBefore; } else if (contextBefore.isList && (!contextAfter.isList || contextAfter.blockType !== contextBefore.blockType || contextAfter.listLevel !== contextBefore.listLevel || contextAfter.listType !== contextBefore.listType)) { return contextBefore; } else if ((!contextBefore.isList || contextBefore.blockType !== contextAfter.blockType || contextBefore.listLevel !== contextAfter.listLevel || contextBefore.listType !== contextAfter.listType) && contextAfter.isList) { return contextAfter; } return context; }

function findTargetBetweenBlocks(clientX, clientY, blocks, draggedBlockType, commonParent) {
    let bestTarget = null;
    let minVerticalDistance = Infinity;
    blocks.forEach((block, index) => {
        const rect = block.getBoundingClientRect();
        if (!rect || rect.height === 0) {
             return;
        }
        const verticalTolerance = 15;
        const isVerticallyClose = (clientY >= rect.top - verticalTolerance) && (clientY <= rect.bottom + verticalTolerance);
        if (!isVerticallyClose) {
            return;
        }
        const blockCenterY = rect.top + rect.height / 2;
        const verticalDistance = Math.abs(clientY - blockCenterY);
        if (verticalDistance < minVerticalDistance) {
            minVerticalDistance = verticalDistance;
            const middleY = rect.top + rect.height / 2;
            let targetBeforeBlock = null;
            let zoneType = null;
            if (clientY < middleY) {
                targetBeforeBlock = block;
                zoneType = 'above';
            } else {
                let nextEl = block.nextElementSibling;
                while(nextEl && !nextEl.matches('.editor-block')) {
                     nextEl = nextEl.nextElementSibling;
                }
                const isNextDragged = nextEl?.dataset?.blockId && draggedBlockIds.has(nextEl.dataset.blockId);
                if (!isNextDragged) {
                    targetBeforeBlock = nextEl;
                    zoneType = 'below';
                } else {
                     return;
                }
            }
            const blockIndentLevel = parseInt(block.dataset.indentLevel || '0', 10);
            let targetIndentLevel = blockIndentLevel;
            let explicitIndent = false;
            const indentContextBlock = (zoneType === 'above') ? block.previousElementSibling?.closest('.editor-block') : block;
            const indentContextLevel = parseInt(indentContextBlock?.dataset.indentLevel || '0', 10);
            const baseIndentMarginPx = blockIndentLevel * NESTED_BLOCK_INDENT_STEP;
            const indentIncreasePos = rect.left + baseIndentMarginPx + INDENT_DETECTION_THRESHOLD;
            const indentDecreasePos = rect.left + baseIndentMarginPx - (INDENT_DETECTION_THRESHOLD * DECREASE_INDENT_THRESHOLD_MULTIPLIER);
            let potentialTargetLevel = blockIndentLevel;
             if (blockIndentLevel > 0 && clientX < indentDecreasePos) { potentialTargetLevel = blockIndentLevel - 1; }
             else if (clientX > indentIncreasePos && canIncreaseIndent(indentContextBlock)) { const increasedLevel = Math.min(MAX_INDENT_LEVEL, indentContextLevel + 1); if (increasedLevel <= indentContextLevel + 1) { potentialTargetLevel = increasedLevel; } }
             if (potentialTargetLevel !== blockIndentLevel) {
                 explicitIndent = true;
                 targetIndentLevel = potentialTargetLevel;
                 if (zoneType === 'above' && targetIndentLevel > blockIndentLevel) { const prevBlock = block.previousElementSibling?.closest('.editor-block'); const prevIndent = parseInt(prevBlock?.dataset.indentLevel || '0', 10); if (!prevBlock || targetIndentLevel > prevIndent + 1) { targetIndentLevel = blockIndentLevel; explicitIndent = false; } }
             }
            bestTarget = {
                beforeBlock: targetBeforeBlock,
                indentLevel: targetIndentLevel,
                parentContainer: commonParent,
                distance: verticalDistance,
                isInside: commonParent !== editorArea,
                explicitIndent: explicitIndent,
                contextBlockType: block.dataset.blockType || 'p',
                zoneType: zoneType,
                baseBlock: block,
                draggedBlockType: draggedBlockType
            };
        }
    });
    return bestTarget;
}

function findTargetInContainer(clientX, clientY, containerWrapper, draggedBlockType) { if (!containerWrapper) return null; const innerBlocks = Array.from(containerWrapper.querySelectorAll(':scope > .editor-block:not(.dragging-clone)')).filter(block => block.offsetParent !== null && !draggedBlockIds.has(block.dataset.blockId)); let target = findTargetBetweenBlocks(clientX, clientY, innerBlocks, draggedBlockType, containerWrapper); if (!target) { const wrapperRect = containerWrapper.getBoundingClientRect(); const wrapperStyle = getComputedStyle(containerWrapper); const topPaddingZone = (parseFloat(wrapperStyle.paddingTop) || 0) + MIN_DROP_ZONE_HEIGHT / 2 + 5; const bottomPaddingZone = (parseFloat(wrapperStyle.paddingBottom) || 0) + MIN_DROP_ZONE_HEIGHT / 2 + 5; const firstChildRect = innerBlocks.length > 0 ? innerBlocks[0].getBoundingClientRect() : null; const lastChildRect = innerBlocks.length > 0 ? innerBlocks[innerBlocks.length - 1].getBoundingClientRect() : null; const isInTopPaddingZone = clientY >= wrapperRect.top && clientY < wrapperRect.top + topPaddingZone; const isAboveFirstChild = !firstChildRect || clientY < firstChildRect.top; let isInsertionAtStart = isInTopPaddingZone && isAboveFirstChild; const isInBottomPaddingZone = clientY <= wrapperRect.bottom && clientY > wrapperRect.bottom - bottomPaddingZone; const isBelowLastChild = !lastChildRect || clientY > lastChildRect.bottom; let isInsertionAtEnd = isInBottomPaddingZone && isBelowLastChild; let baseBlockForContext = null; if (isInsertionAtStart && firstChildRect) { baseBlockForContext = innerBlocks[0]; } else if (isInsertionAtEnd && lastChildRect) { baseBlockForContext = innerBlocks[innerBlocks.length - 1]; } else if (innerBlocks.length > 0) { baseBlockForContext = innerBlocks.reduce((closest, child) => { const childRect = child.getBoundingClientRect(); const dist = Math.abs(clientY - (childRect.top + childRect.height / 2)); return dist < closest.dist ? { dist, block: child } : closest; }, { dist: Infinity, block: null }).block; } if (innerBlocks.length === 0 && clientY >= wrapperRect.top && clientY <= wrapperRect.bottom) { isInsertionAtStart = true; isInsertionAtEnd = false; } if (isInsertionAtStart || isInsertionAtEnd) { target = { beforeBlock: isInsertionAtStart ? (innerBlocks[0] || null) : null, indentLevel: 0, parentContainer: containerWrapper, distance: isInsertionAtStart ? (clientY - wrapperRect.top) : (wrapperRect.bottom - clientY), isInside: true, explicitIndent: false, contextBlockType: baseBlockForContext?.dataset.blockType || 'p', zoneType: isInsertionAtStart ? 'above' : 'below', baseBlock: baseBlockForContext, draggedBlockType: draggedBlockType }; } } return target; }

function findDropTargetAndShowIndicator(clientX, clientY, draggedBlockType) {
    let finalTarget = null;
    let sequenceToHighlight = { parent: null, children: [] };
    const targetElement = document.elementFromPoint(clientX, clientY);
    if (!targetElement || !mainContent?.contains(targetElement)) {
        if (dropIndicator) dropIndicator.style.display = 'none';
        clearListHighlight();
        currentDropTarget = { beforeBlock: null, indentLevel: 0, parentContainer: null, isInsideContainer: false, indicatorType: 1, contextBlockType: 'p', explicitIndent: false, zoneType: null, baseBlock: null, draggedBlockType: 'p' };
        return;
    }
    const hoveredContainerBlock = targetElement.closest('.editor-block[data-block-type="callout"], .editor-block[data-block-type="toggle"]');
    if (hoveredContainerBlock && !draggedBlockIds.has(hoveredContainerBlock.dataset.blockId)) {
        const containerRect = hoveredContainerBlock.getBoundingClientRect();
        const isNearTopEdge = clientY < containerRect.top + CONTAINER_EDGE_THRESHOLD;
        const isNearBottomEdge = clientY > containerRect.bottom - CONTAINER_EDGE_THRESHOLD;
        let considerOutside = isNearTopEdge || isNearBottomEdge;
        let containerWrapper = null;
        if (hoveredContainerBlock.dataset.blockType === 'callout') {
            containerWrapper = hoveredContainerBlock.querySelector(':scope > .callout-content-wrapper');
        } else {
            containerWrapper = getToggleChildrenWrapperElement(hoveredContainerBlock);
        }
        if (containerWrapper) {
            finalTarget = findTargetInContainer(clientX, clientY, containerWrapper, draggedBlockType);
        }
        if (!finalTarget) {
            if (!considerOutside) {
                 finalTarget = null;
            } else {
                 const outerParentContainer = getBlockParentContainer(hoveredContainerBlock);
                 if (outerParentContainer) {
                     const potentialOuterTarget = findTargetBetweenBlocks(clientX, clientY, [hoveredContainerBlock], draggedBlockType, outerParentContainer);
                     if (potentialOuterTarget) {
                         finalTarget = potentialOuterTarget;
                         finalTarget.isInside = false;
                         if (clientY < containerRect.top + containerRect.height / 2) { finalTarget.beforeBlock = hoveredContainerBlock; finalTarget.zoneType = 'above'; } else { let nextSibling = hoveredContainerBlock.nextElementSibling; while(nextSibling && !nextSibling.matches('.editor-block')) { nextSibling = nextSibling.nextElementSibling; } finalTarget.beforeBlock = nextSibling; finalTarget.zoneType = 'below'; }
                     }
                 }
            }
        }
    } else {
         const directHoveredBlock = targetElement.closest('.editor-block:not(.dragging-clone)');
         const parentContainer = getBlockParentContainer(directHoveredBlock || targetElement);
         if (parentContainer) {
            const isInsideHandledContainer = parentContainer.matches('.callout-content-wrapper, .toggle-children-wrapper');
            if (!isInsideHandledContainer) {
                 const blocksInScope = Array.from(parentContainer.querySelectorAll(':scope > .editor-block:not(.dragging-clone)')).filter(block => block.offsetParent !== null && !draggedBlockIds.has(block.dataset.blockId));
                 finalTarget = findTargetBetweenBlocks(clientX, clientY, blocksInScope, draggedBlockType, parentContainer);
            }
        }
    }
    if (finalTarget) {
        let absoluteIndentLevel = finalTarget.indentLevel;
        if (finalTarget.isInside && finalTarget.parentContainer) { const parentContainerBlock = finalTarget.parentContainer.closest('.editor-block[data-block-type="callout"], .editor-block[data-block-type="toggle"]'); if (parentContainerBlock) { const parentIndent = parseInt(parentContainerBlock.dataset.indentLevel || '0', 10); absoluteIndentLevel = parentIndent + finalTarget.indentLevel; } }
        absoluteIndentLevel = Math.min(absoluteIndentLevel, MAX_INDENT_LEVEL);
        finalTarget.indentLevel = absoluteIndentLevel;
        let finalIndicatorType = 1;
        const isListContext = (finalTarget.contextBlockType === 'li' || finalTarget.contextBlockType === 'todo');
        if (isListContext) { if (absoluteIndentLevel === 2) finalIndicatorType = 4; else if (absoluteIndentLevel === 1) finalIndicatorType = 3; }
        finalTarget.indicatorType = finalIndicatorType;
        updateDropIndicator(finalTarget);
        currentDropTarget = { ...finalTarget };
        sequenceToHighlight = findListSequenceNearBlock(finalTarget.baseBlock);
    } else {
        if (dropIndicator) dropIndicator.style.display = 'none';
        sequenceToHighlight = { parent: null, children: [] };
    }
    const isSameParent = sequenceToHighlight.parent === highlightedListSequence.parent;
    const currentChildIds = highlightedListSequence.children.map(c => c.dataset.blockId);
    const newChildIds = sequenceToHighlight.children.map(c => c.dataset.blockId);
    const isSameChildren = currentChildIds.length === newChildIds.length && currentChildIds.every((id, index) => id === newChildIds[index]);
    if (!isSameParent || !isSameChildren) { if (sequenceToHighlight.parent) { applyListHighlight(sequenceToHighlight); } else { clearListHighlight(); } }
}

function updateDropIndicator(targetInfo) { const { beforeBlock, indentLevel, parentContainer, indicatorType, contextBlockType } = targetInfo; if (!dropIndicator || !parentContainer) { if (dropIndicator) dropIndicator.style.display = 'none'; return; } const containerRect = parentContainer.getBoundingClientRect(); let targetTop = 0; let targetLeft = 0; let targetWidth = 0; const containerStyle = getComputedStyle(parentContainer); const containerPaddingLeft = parseFloat(containerStyle.paddingLeft) || 0; const containerPaddingRight = parseFloat(containerStyle.paddingRight) || 0; targetLeft = containerRect.left + window.scrollX + containerPaddingLeft; targetWidth = parentContainer.clientWidth - containerPaddingLeft - containerPaddingRight; let indentSizePxL1 = 0; let indentSizePxL2 = 0; const isListTarget = (contextBlockType === 'li' || contextBlockType === 'todo'); const calculateIndentPx = (level) => { if (level <= 0) return 0; let size = 0; if (isListTarget) { const effectiveLevel = Math.min(level, 2); const indentMarginPx = effectiveLevel * NESTED_BLOCK_INDENT_STEP; size = indentMarginPx + LIST_ITEM_BASE_TEXT_PADDING_PX; if (effectiveLevel === 1) size += LEVEL_1_INDICATOR_ADJUSTMENT_PX; else if (effectiveLevel === 2) size += LEVEL_2_INDICATOR_ADJUSTMENT_PX; } else { size = level * NESTED_BLOCK_INDENT_STEP; } return Math.max(0, size); }; if (indicatorType === 3 || indicatorType === 4) { indentSizePxL1 = calculateIndentPx(1); } if (indicatorType === 4) { indentSizePxL2 = calculateIndentPx(2); if (indentSizePxL1 > indentSizePxL2) { indentSizePxL1 = indentSizePxL2; } } dropIndicator.style.setProperty('--indent-size-l1', `${indentSizePxL1}px`); dropIndicator.style.setProperty('--indent-size-l2', `${indentSizePxL2}px`); const indicatorColorValue = getComputedStyle(document.documentElement).getPropertyValue('--drop-indicator-color').trim() || '#8FCDFF'; let rgbString = '143, 205, 255'; if (indicatorColorValue.startsWith('#')) { const hex = indicatorColorValue.substring(1); if (hex.length === 3) { const r = parseInt(hex[0] + hex[0], 16); const g = parseInt(hex[1] + hex[1], 16); const b = parseInt(hex[2] + hex[2], 16); rgbString = `${r}, ${g}, ${b}`; } else if (hex.length === 6) { const r = parseInt(hex.substring(0, 2), 16); const g = parseInt(hex.substring(2, 4), 16); const b = parseInt(hex.substring(4, 6), 16); rgbString = `${r}, ${g}, ${b}`; } } else if (indicatorColorValue.startsWith('rgb(')) { rgbString = indicatorColorValue.substring(4, indicatorColorValue.length - 1).split(',').map(s => s.trim()).join(', '); } dropIndicator.style.setProperty('--drop-indicator-color-rgb', rgbString); dropIndicator.style.left = `${targetLeft}px`; dropIndicator.style.width = `${targetWidth}px`; dropIndicator.classList.remove('indicator-level-0', 'indicator-fade', 'indicator-level-2-fade'); if (indicatorType === 1) { dropIndicator.classList.add('indicator-level-0'); } else if (indicatorType === 3) { dropIndicator.classList.add('indicator-fade'); } else if (indicatorType === 4) { dropIndicator.classList.add('indicator-level-2-fade'); } else { dropIndicator.classList.add('indicator-level-0'); } if (beforeBlock) { const beforeRect = beforeBlock.getBoundingClientRect(); targetTop = beforeRect.top + window.scrollY - (INDICATOR_HEIGHT / 2); } else { const lastBlock = parentContainer.lastElementChild?.matches('.editor-block') ? parentContainer.lastElementChild : null; if (lastBlock) { const lastRect = lastBlock.getBoundingClientRect(); targetTop = lastRect.bottom + window.scrollY + (INDICATOR_HEIGHT / 4); } else { const parentPaddingTop = parseFloat(containerStyle.paddingTop) || 0; targetTop = containerRect.top + window.scrollY + parentPaddingTop + 1; } } dropIndicator.style.top = `${targetTop}px`; dropIndicator.style.display = 'block'; }

function getFinalDropTarget() {
    if (currentDropTarget.parentContainer) {
        return { ...currentDropTarget };
    }
    return null;
}

function moveBlocksToTarget(dropTargetInfo, currentDraggedBlockIds) {
    const { beforeBlock, indentLevel, parentContainer, isInsideContainer } = dropTargetInfo;
    if (!draggedElements || draggedElements.length === 0) { return false; }
    if (!parentContainer || !document.body.contains(parentContainer)) { return false; }
    let targetListType = null;
    let targetBlockTypeContext = 'p';
    let isListContext = false;
    const blockBeforeDrop = beforeBlock ? beforeBlock.previousElementSibling?.closest('.editor-block') : parentContainer.lastElementChild?.closest('.editor-block');
    const blockAfterDrop = beforeBlock?.closest('.editor-block');
    const contextBefore = { isList: blockBeforeDrop && ['li', 'todo'].includes(blockBeforeDrop.dataset.blockType), type: blockBeforeDrop?.dataset.blockType, listType: blockBeforeDrop?.dataset.listType, indent: parseInt(blockBeforeDrop?.dataset.indentLevel || '0', 10) };
    const contextAfter = { isList: blockAfterDrop && ['li', 'todo'].includes(blockAfterDrop.dataset.blockType), type: blockAfterDrop?.dataset.blockType, listType: blockAfterDrop?.dataset.listType, indent: parseInt(blockAfterDrop?.dataset.indentLevel || '0', 10) };
    if (indentLevel > 0) { if (contextBefore.isList && (indentLevel === contextBefore.indent || indentLevel === contextBefore.indent + 1)) { isListContext = true; targetBlockTypeContext = contextBefore.type; targetListType = contextBefore.listType; } else if (contextAfter.isList && indentLevel === contextAfter.indent) { isListContext = true; targetBlockTypeContext = contextAfter.type; targetListType = contextAfter.listType; } }
    const fragment = document.createDocumentFragment();
    const blocksToReformat = [];
    draggedElements.forEach((block, index) => {
        const blockId = block?.dataset?.blockId;
        if (!block || !document.contains(block)) { return; }
        const originalType = block.dataset.blockType || 'p';
        const originalListType = block.dataset.listType || null;
        let finalIndentLevel = indentLevel;
        let needsReformat = false;
        let newType = originalType;
        let newListType = originalListType;
        block.setAttribute('data-indent-level', String(finalIndentLevel));
        if (finalIndentLevel === 0 && !['li', 'todo'].includes(originalType)) {
            block.removeAttribute('data-indent-level');
        } else if (finalIndentLevel > 0 && !block.hasAttribute('data-indent-level')) {
            block.setAttribute('data-indent-level', String(finalIndentLevel));
        }
        if (isListContext) {
            if (!['li', 'todo'].includes(originalType)) {
                needsReformat = true; newType = targetBlockTypeContext; newListType = targetListType;
            } else if (originalType !== targetBlockTypeContext || originalListType !== targetListType) {
                needsReformat = true; newType = targetBlockTypeContext; newListType = targetListType;
            }
        } else {
            if (['li', 'todo'].includes(originalType)) {
                needsReformat = true; newType = 'p'; newListType = null;
            }
        }
        if (['h1', 'h2', 'h3', 'quote', 'callout', 'toggle'].includes(newType) && !isInsideContainer) {
            finalIndentLevel = 0;
            block.removeAttribute('data-indent-level');
        }
        if (needsReformat) {
             const contentElement = getEditableContentElement(block);
             blocksToReformat.push({ id: blockId, newType: newType, newListType: newListType, finalIndentLevel: finalIndentLevel, originalHtml: contentElement ? contentElement.innerHTML : '' });
        }
        if (block.hasAttribute('data-in-quote')) {
             block.removeAttribute('data-in-quote');
        }
        try {
             fragment.appendChild(block);
        } catch (appendError) {}
    });
    if (fragment.childNodes.length === 0) { return false; }
    try {
        let referenceNode = null;
        const intendedBeforeBlock = dropTargetInfo.beforeBlock;
        if (intendedBeforeBlock) {
            const intendedBlockId = intendedBeforeBlock.dataset?.blockId;
            if (intendedBlockId && currentDraggedBlockIds.has(intendedBlockId)) {
                 let nextSibling = intendedBeforeBlock.nextElementSibling;
                 while (nextSibling && nextSibling.matches('.editor-block') && currentDraggedBlockIds.has(nextSibling.dataset?.blockId)) {
                     nextSibling = nextSibling.nextElementSibling;
                 }
                 referenceNode = nextSibling;
            }
            else if (intendedBeforeBlock.parentElement === parentContainer) {
                if (document.body.contains(intendedBeforeBlock)) {
                     referenceNode = intendedBeforeBlock;
                } else {
                     referenceNode = null;
                }
            }
            else {
                 referenceNode = null;
            }
        }
        else {
            referenceNode = null;
        }
        parentContainer.insertBefore(fragment, referenceNode);
        blocksToReformat.forEach(reformatInfo => {
            const blockInDom = document.querySelector(`.editor-block[data-block-id="${reformatInfo.id}"]`);
            if (blockInDom) {
                 changeBlockType(blockInDom, reformatInfo.newType, reformatInfo.newListType, { indentLevel: reformatInfo.finalIndentLevel, html: reformatInfo.originalHtml });
            }
        });
        return true;
    } catch (error) {
        return false;
    }
}

// Добавляем export к функции
export function getBlockDataRecursive(blockElement) {
    const blockId = parseInt(blockElement?.dataset.blockId, 10);
    if (!blockElement || isNaN(blockId)) { return null; }

    const blockType = blockElement.dataset.blockType || 'p';
    const blockData = { type: blockType };

    blockData.indentLevel = parseInt(blockElement.dataset.indentLevel || '0', 10);
    blockData.inQuote = blockElement.hasAttribute('data-in-quote');

    if (blockType === 'callout') {
        const wrapper = blockElement.querySelector(':scope > .callout-content-wrapper');
        blockData.children = wrapper ? Array.from(wrapper.children).map(child => getBlockDataRecursive(child)).filter(Boolean) : [];
    } else if (blockType === 'toggle') {
        const titleElement = getToggleTitleElement(blockElement);
        const wrapper = getToggleChildrenWrapperElement(blockElement);
        blockData.titleHtml = titleElement ? titleElement.innerHTML : '';
        blockData.isOpen = blockElement.dataset.isOpen === 'true';
        blockData.children = wrapper ? Array.from(wrapper.children).map(child => getBlockDataRecursive(child)).filter(Boolean) : [];
    } else {
        const contentEl = getEditableContentElement(blockElement);
        blockData.html = contentEl ? contentEl.innerHTML : '';
        if (blockType === 'li') { blockData.listType = blockElement.dataset.listType || 'ul'; }
        if (blockType === 'todo') { blockData.checked = blockElement.dataset.checked === 'true'; }
        if (blockType === 'image') { blockData.src = blockElement.dataset.imageSrc || blockElement.querySelector('img')?.src || null;}
    }

    Object.keys(blockData).forEach(key => {
        if (blockData[key] === null || blockData[key] === undefined || blockData[key] === false) {
             if (key !== 'checked' && key !== 'isOpen' && key !== 'inQuote') delete blockData[key];
        }
        if (key === 'indentLevel' && blockData[key] === 0 && !['li', 'todo'].includes(blockData.type)) { delete blockData[key]; }
    });
    return blockData;
}


export function initializeDragAndDrop() {
    if (!editorArea) {
        return;
    }
    editorArea.addEventListener('mousedown', handleDragStart, true);
}

export function getIsDragging() {
     return isDragging;
}