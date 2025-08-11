import { editorArea } from './domElements.js';
import { getSelectedBlockIds, getActiveDocId, getSuggestEditMode } from './state.js';
import { blockTypes as slashMenuItemsData } from './slashMenuController.js';
import { changeBlockType } from './blockFormatter.js';
import { saveDocumentContent } from './documentManager.js';
import { updateListAttributes } from './listManager.js';
import { updateAllQuoteConnections, updateQuoteConnectionsAround, updateQuoteConnection } from './quoteManager.js';
import { createBlockElement } from './blockFactory.js';
import { getBlockParentContainer, getEditableContentElement, getToggleTitleElement, getCalloutPrimaryContentElement, updatePlaceholderVisibility } from './blockUtils.js';
import { getBlockIdsInOrder, clearBlockSelection, updateSelectionVisuals } from './selectionManager.js';
import { focusAtStart, focusAtEnd } from './utils.js';
import { showTooltip, hideTooltip } from './textContextMenuController.js';
import { recordSuggestion } from './suggestions/suggestionManager.js';
import { BLOCK_FORMAT_PLACEHOLDER_TEXT } from './config.js';
import { getBlockDataRecursive } from './eventHandlers/dragAndDropHandler.js';


let mainMenuElement = null;
let subMenuElement = null;
let targetBlockElement = null;
let isMainMenuVisible = false;
let isSubMenuVisible = false;
let submenuTimeoutId = null;
let currentSelectedIndex = -1;
let currentSubmenuSelectedIndex = -1;


const SUBMENU_SHOW_DELAY = 150;
const SUBMENU_HIDE_DELAY = 250;

const mainMenuItems = [
    { action: 'delete',      label: 'Удалить',        icon: 'Icons/Delete.svg' },
    { action: 'duplicate',   label: 'Дублировать',    icon: 'Icons/Duplicate.svg' },
    { action: 'change-type', label: 'Изменить блок',  icon: 'Icons/Change Block.svg', hasSubmenu: true }
];

function createMenuElements() {
    if (!mainMenuElement) {
        mainMenuElement = document.createElement('div');
        mainMenuElement.id = 'handle-context-menu';
        mainMenuElement.className = 'handle-menu';
        mainMenuElement.setAttribute('tabindex', '-1');
        document.body.appendChild(mainMenuElement);
    }
    if (!subMenuElement) {
        subMenuElement = document.createElement('div');
        subMenuElement.id = 'handle-context-submenu';
        subMenuElement.className = 'handle-menu submenu';
        subMenuElement.setAttribute('tabindex', '-1');
        document.body.appendChild(subMenuElement);
    }
}

function populateMainMenu() {
    if (!mainMenuElement) return;
    mainMenuElement.innerHTML = '';

    mainMenuItems.forEach(itemData => {
        const menuItem = document.createElement('div');
        menuItem.className = 'handle-menu-item';
        menuItem.dataset.action = itemData.action;

        const iconSpan = document.createElement('span');
        iconSpan.className = 'handle-menu-icon';
        iconSpan.innerHTML = `<img src="${itemData.icon}" alt="">`;

        const labelSpan = document.createElement('span');
        labelSpan.className = 'handle-menu-label';
        labelSpan.textContent = itemData.label;

        menuItem.appendChild(iconSpan);
        menuItem.appendChild(labelSpan);

        if (itemData.hasSubmenu) {
            const arrowSpan = document.createElement('span');
            arrowSpan.className = 'handle-menu-arrow';
            arrowSpan.innerHTML = '&#9654;';
            menuItem.appendChild(arrowSpan);
            menuItem.classList.add('has-submenu');
        }

        mainMenuElement.appendChild(menuItem);

        menuItem.addEventListener('mouseover', (e) => {
            const items = Array.from(mainMenuElement.querySelectorAll('.handle-menu-item'));
            currentSelectedIndex = items.indexOf(e.currentTarget);
            updateHighlight(mainMenuElement, currentSelectedIndex);
        });
    });
}

function populateSubMenu() {
    if (!subMenuElement) return;
    subMenuElement.innerHTML = '';

    slashMenuItemsData.forEach(itemData => {
        const subMenuItem = document.createElement('div');
        subMenuItem.className = 'handle-menu-item';
        subMenuItem.dataset.blockType = itemData.type;
        if (itemData.listType) {
            subMenuItem.dataset.listType = itemData.listType;
        }

        const iconSpan = document.createElement('span');
        iconSpan.className = 'handle-menu-icon';
        iconSpan.innerHTML = itemData.iconHtml || '';

        const labelSpan = document.createElement('span');
        labelSpan.className = 'handle-menu-label';
        labelSpan.textContent = itemData.label;

        subMenuItem.appendChild(iconSpan);
        subMenuItem.appendChild(labelSpan);
        subMenuElement.appendChild(subMenuItem);
        
        subMenuItem.addEventListener('mouseover', (e) => {
            const items = Array.from(subMenuElement.querySelectorAll('.handle-menu-item'));
            currentSubmenuSelectedIndex = items.indexOf(e.currentTarget);
            updateHighlight(subMenuElement, currentSubmenuSelectedIndex);
        });
    });
}

function positionMenu(menuEl, anchor, isSub = false) {
    const menuRect = menuEl.getBoundingClientRect();
    let anchorRect;

    if (anchor instanceof Element) {
        anchorRect = anchor.getBoundingClientRect();
    } else if (anchor instanceof MouseEvent) {
        anchorRect = { top: anchor.clientY, bottom: anchor.clientY, left: anchor.clientX, right: anchor.clientX, width: 0, height: 0 };
    } else {
        return;
    }

    let top, left;

    if (isSub && anchor instanceof Element) {
        top = anchorRect.top;
        left = anchorRect.right + 2;
    } else {
        top = anchorRect.bottom + 5;
        left = anchorRect.left;
    }

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    if (left + menuRect.width > viewportWidth) {
        left = isSub ? anchorRect.left - menuRect.width - 2 : viewportWidth - menuRect.width - 10;
    }
    if (top + menuRect.height > viewportHeight) {
        top = viewportHeight - menuRect.height - 10;
    }
    if (left < 10) left = 10;
    if (top < 10) top = 10;

    menuEl.style.top = `${top}px`;
    menuEl.style.left = `${left}px`;
}

function performDelete() {
    if (!targetBlockElement) return;

    const blockIdToDelete = targetBlockElement.dataset.blockId;
    const selectedIds = getSelectedBlockIds();
    let blocksToRemove = [];

    if (selectedIds.size > 0 && selectedIds.has(blockIdToDelete)) {
        const orderedTopLevelIds = getBlockIdsInOrder();
        let firstBlockToRemove = null;
        let lastBlockToRemove = null;

        selectedIds.forEach(id => {
            const block = document.querySelector(`.editor-block[data-block-id="${id}"]`);
            if (block) {
                blocksToRemove.push(block);
                const topLevelAncestor = block.closest('.editor-area > .editor-block');
                 if (topLevelAncestor && orderedTopLevelIds.includes(topLevelAncestor.dataset.blockId)) {
                     const index = orderedTopLevelIds.indexOf(topLevelAncestor.dataset.blockId);
                     if (index !== -1) {
                          if (firstBlockToRemove === null || index < orderedTopLevelIds.indexOf(firstBlockToRemove.dataset.blockId)) firstBlockToRemove = topLevelAncestor;
                          if (lastBlockToRemove === null || index > orderedTopLevelIds.indexOf(lastBlockToRemove.dataset.blockId)) lastBlockToRemove = topLevelAncestor;
                     }
                 }
            }
        });

        if (blocksToRemove.length === 0) { clearBlockSelection(); return; }

        let focusNextBlock = null;
        let focusEnd = false;
        if (lastBlockToRemove) { let nextSibling = lastBlockToRemove.nextElementSibling; while(nextSibling && !nextSibling.matches('.editor-block')) nextSibling = nextSibling.nextElementSibling; if (nextSibling?.matches('.editor-block')) focusNextBlock = nextSibling; }
        if (!focusNextBlock && firstBlockToRemove) { let prevSibling = firstBlockToRemove.previousElementSibling; while(prevSibling && !prevSibling.matches('.editor-block')) prevSibling = prevSibling.previousElementSibling; if (prevSibling?.matches('.editor-block')) { focusNextBlock = prevSibling; focusEnd = true; } }

        blocksToRemove.forEach(block => block.remove());
        clearBlockSelection();

        if (editorArea && editorArea.children.length === 0) {
             const newBlock = createBlockElement({ type: 'p', html: '' });
             if(newBlock) {
                 editorArea.appendChild(newBlock);
                 updatePlaceholderVisibility(newBlock);
             }
        } else if (focusNextBlock) {
            requestAnimationFrame(() => {
                const content = getEditableContentElement(focusNextBlock) || getToggleTitleElement(focusNextBlock);
                if (content) { focusEnd ? focusAtEnd(content) : focusAtStart(content); }
                else { focusNextBlock.focus?.(); }
            });
        }
    } else {
        const blockToRemove = document.querySelector(`.editor-block[data-block-id="${blockIdToDelete}"]`);
        if (!blockToRemove) return;

        const nextBlock = blockToRemove.nextElementSibling?.closest('.editor-block');
        const prevBlock = blockToRemove.previousElementSibling?.closest('.editor-block');
        const parentContainer = getBlockParentContainer(blockToRemove);

        blockToRemove.remove();
        clearBlockSelection();

        if (parentContainer && parentContainer !== editorArea && parentContainer.children.length === 0) {
            const containerBlock = parentContainer.closest('.editor-block');
            if (containerBlock?.dataset.blockType === 'callout') {
            } else if (containerBlock?.dataset.blockType === 'toggle') {
                 const pData = { type: 'p', html: '' };
                 const pEl = createBlockElement(pData);
                 if(pEl && parentContainer.appendChild) parentContainer.appendChild(pEl);
                 updatePlaceholderVisibility(pEl);
            }
        } else if (editorArea && editorArea.children.length === 0) {
             const newBlock = createBlockElement({ type: 'p', html: '' });
             if(newBlock) {
                 editorArea.appendChild(newBlock);
                 updatePlaceholderVisibility(newBlock);
             }
        } else {
             requestAnimationFrame(() => {
                let focusTarget = nextBlock || prevBlock;
                let focusAtEndFlag = !nextBlock && prevBlock;
                if (focusTarget) {
                    const content = getEditableContentElement(focusTarget) || getToggleTitleElement(focusTarget);
                    if (content) { focusAtEndFlag ? focusAtEnd(content) : focusAtStart(content); }
                    else { focusTarget.focus?.(); }
                }
            });
        }
    }

    saveDocumentContent();
    updateListAttributes();
    updateAllQuoteConnections();
}

function performDuplicate() {
    if (!targetBlockElement) return;

    const sourceBlockId = targetBlockElement.dataset.blockId;
    const selectedIds = getSelectedBlockIds();
    let blocksToDuplicateElements = [];
    let lastOriginalBlock = null;

    if (selectedIds.size > 0 && selectedIds.has(sourceBlockId)) {
        const orderedIds = getBlockIdsInOrder();
        orderedIds.forEach(id => {
             if (selectedIds.has(id)) {
                 const blockEl = document.querySelector(`.editor-block[data-block-id="${id}"]`);
                 if (blockEl) { blocksToDuplicateElements.push(blockEl); }
             }
        });
        lastOriginalBlock = blocksToDuplicateElements[blocksToDuplicateElements.length - 1];
    } else {
        const blockEl = document.querySelector(`.editor-block[data-block-id="${sourceBlockId}"]`);
         if (blockEl) { blocksToDuplicateElements.push(blockEl); lastOriginalBlock = blockEl; }
    }

    if (blocksToDuplicateElements.length === 0 || !lastOriginalBlock) { return; }

    let lastDuplicatedElement = null;
    const fragment = document.createDocumentFragment();

    blocksToDuplicateElements.forEach(originalBlock => {
        const blockData = getBlockDataRecursive(originalBlock);
        if (blockData) {
            delete blockData.id;
            const newBlockElement = createBlockElement(blockData);
            if (newBlockElement) {
                 fragment.appendChild(newBlockElement);
                 lastDuplicatedElement = newBlockElement;
                 updatePlaceholderVisibility(newBlockElement);
            }
        }
    });

    const parentContainer = getBlockParentContainer(lastOriginalBlock);
    if (parentContainer && fragment.childNodes.length > 0) {
         parentContainer.insertBefore(fragment, lastOriginalBlock.nextSibling);
         saveDocumentContent();
         updateListAttributes();
         updateAllQuoteConnections();

         if (lastDuplicatedElement) {
              requestAnimationFrame(() => {
                 let elementToFocus = getEditableContentElement(lastDuplicatedElement)
                                       || getToggleTitleElement(lastDuplicatedElement)
                                       || getCalloutPrimaryContentElement(lastDuplicatedElement);
                 if (elementToFocus) { focusAtStart(elementToFocus); }
                 else { lastDuplicatedElement.focus?.(); }
             });
         }
    }
    clearBlockSelection();
}

function handleMenuItemClick(event) {
    const menuItem = event.target.closest('.handle-menu-item');
    if (!menuItem || !mainMenuElement.contains(menuItem)) return;

    const action = menuItem.dataset.action;

    switch (action) {
        case 'delete': performDelete(); break;
        case 'duplicate': performDuplicate(); break;
        case 'change-type': return;
        default: break;
    }
    hideHandleContextMenu();
}

function handleSubmenuItemClick(event) {
    const subMenuItem = event.target.closest('.handle-menu-item');
    if (!subMenuItem || !subMenuElement.contains(subMenuItem)) return;

    const newBlockType = subMenuItem.dataset.blockType;
    const newListType = subMenuItem.dataset.listType || null;

    if (targetBlockElement && newBlockType) {
        if (getSuggestEditMode()) {
            const originalFullBlockData = getBlockDataRecursive(targetBlockElement);
            let originalMainContentHtml = '';
            if (originalFullBlockData) {
                if (originalFullBlockData.type === 'toggle') {
                    originalMainContentHtml = originalFullBlockData.titleHtml || '';
                } else if (originalFullBlockData.type === 'callout') {
                    const firstChild = originalFullBlockData.children && originalFullBlockData.children[0];
                    if (firstChild && firstChild.type === 'p') {
                        originalMainContentHtml = firstChild.html || '';
                    }
                } else {
                    originalMainContentHtml = originalFullBlockData.html || '';
                }
            }

            const changedBlock = changeBlockType(targetBlockElement, newBlockType, newListType);

            if (changedBlock && originalFullBlockData) {
                const metadata = {
                    originalFullBlockData: originalFullBlockData,
                    isBlockFormatPlaceholder: true
                };
                recordSuggestion(
                    changedBlock.dataset.blockId,
                    originalMainContentHtml,
                    BLOCK_FORMAT_PLACEHOLDER_TEXT,
                    null,
                    metadata
                );
            }
        } else {
            changeBlockType(targetBlockElement, newBlockType, newListType);
        }
    }
    hideHandleContextMenu();
}

function handleMouseEnterSubmenuTrigger(event) {
    const menuItem = event.target.closest('.handle-menu-item[data-action="change-type"]');
    if (!menuItem) return;
    clearTimeout(submenuTimeoutId);
    submenuTimeoutId = setTimeout(() => { showBlockTypeSubmenu(menuItem); }, SUBMENU_SHOW_DELAY);
}

function handleMouseLeaveSubmenuTrigger(event) {
    clearTimeout(submenuTimeoutId);
    submenuTimeoutId = setTimeout(() => { }, SUBMENU_HIDE_DELAY);
}

function handleMouseEnterSubmenu(event) {
    clearTimeout(submenuTimeoutId);
}

function handleMouseLeaveMainMenu(event) {
    submenuTimeoutId = setTimeout(() => {
        if (!subMenuElement || !subMenuElement.matches(':hover')) { hideBlockTypeSubmenu(); }
    }, SUBMENU_HIDE_DELAY);
}

function handleMouseLeaveSubmenu(event) {
     submenuTimeoutId = setTimeout(() => { hideBlockTypeSubmenu(); }, SUBMENU_HIDE_DELAY);
}

function handleClickOutside(event) {
    if (isMainMenuVisible && mainMenuElement && !mainMenuElement.contains(event.target) &&
        (!isSubMenuVisible || !subMenuElement || !subMenuElement.contains(event.target)) )
    {
        const handle = targetBlockElement?.querySelector('.drag-handle');
        if (!handle || !handle.contains(event.target)) {
            hideHandleContextMenu();
        }
    }
}

function showBlockTypeSubmenu(anchorElement) {
    if (!subMenuElement || !mainMenuElement) createMenuElements();
    if (!anchorElement) return;
    populateSubMenu();
    subMenuElement.style.display = 'block';
    isSubMenuVisible = true;
    positionMenu(subMenuElement, anchorElement, true);
    subMenuElement.removeEventListener('click', handleSubmenuItemClick);
    subMenuElement.addEventListener('click', handleSubmenuItemClick);
    subMenuElement.removeEventListener('mouseenter', handleMouseEnterSubmenu);
    subMenuElement.removeEventListener('mouseleave', handleMouseLeaveSubmenu);
    subMenuElement.addEventListener('mouseenter', handleMouseEnterSubmenu);
    subMenuElement.addEventListener('mouseleave', handleMouseLeaveSubmenu);
    mainMenuElement.focus();
}

function hideBlockTypeSubmenu() {
    clearTimeout(submenuTimeoutId);
    if (subMenuElement) {
        subMenuElement.style.display = 'none';
        subMenuElement.removeEventListener('click', handleSubmenuItemClick);
        subMenuElement.removeEventListener('mouseenter', handleMouseEnterSubmenu);
        subMenuElement.removeEventListener('mouseleave', handleMouseLeaveSubmenu);
    }
    isSubMenuVisible = false;
    currentSubmenuSelectedIndex = -1;
    if (isMainMenuVisible) {
        mainMenuElement.focus();
    }
}

function updateHighlight(menuEl, index) {
    const items = menuEl.querySelectorAll('.handle-menu-item');
    items.forEach((item, i) => {
        item.classList.toggle('selected', i === index);
        if (i === index) {
            item.scrollIntoView({ block: 'nearest' });
        }
    });
}

function handleKeyDown(event) {
    if (!isMainMenuVisible) return;

    let activeMenu = isSubMenuVisible ? subMenuElement : mainMenuElement;
    let selectedIndex = isSubMenuVisible ? currentSubmenuSelectedIndex : currentSelectedIndex;
    let items = activeMenu.querySelectorAll('.handle-menu-item');

    switch (event.key) {
        case 'ArrowDown':
            event.preventDefault();
            selectedIndex = (selectedIndex + 1) % items.length;
            break;
        case 'ArrowUp':
            event.preventDefault();
            selectedIndex = (selectedIndex - 1 + items.length) % items.length;
            break;
        case 'ArrowRight':
            if (!isSubMenuVisible && items[selectedIndex]?.classList.contains('has-submenu')) {
                event.preventDefault();
                showBlockTypeSubmenu(items[selectedIndex]);
            }
            break;
        case 'ArrowLeft':
            if (isSubMenuVisible) {
                event.preventDefault();
                hideBlockTypeSubmenu();
            }
            break;
        case 'Enter':
            event.preventDefault();
            if (selectedIndex > -1) {
                items[selectedIndex].click();
            }
            break;
        case 'Escape':
            event.preventDefault();
            hideHandleContextMenu();
            break;
        default:
            return;
    }

    if (isSubMenuVisible) {
        currentSubmenuSelectedIndex = selectedIndex;
    } else {
        currentSelectedIndex = selectedIndex;
    }
    updateHighlight(activeMenu, selectedIndex);
}

export function initializeHandleContextMenu() {
    createMenuElements();
}

export function showHandleContextMenu(blockElement, event) {
    if (!blockElement || !event) return;
    if (isMainMenuVisible && targetBlockElement !== blockElement) { hideHandleContextMenu(); }

    targetBlockElement = blockElement;

    if (!mainMenuElement) createMenuElements();
    populateMainMenu();
    mainMenuElement.style.display = 'block';
    isMainMenuVisible = true;
    currentSelectedIndex = -1;
    positionMenu(mainMenuElement, event);

    mainMenuElement.focus();

    mainMenuElement.removeEventListener('click', handleMenuItemClick);
    mainMenuElement.addEventListener('click', handleMenuItemClick);

    const changeTypeItem = mainMenuElement.querySelector('.handle-menu-item[data-action="change-type"]');
    changeTypeItem?.removeEventListener('mouseenter', handleMouseEnterSubmenuTrigger);
    changeTypeItem?.removeEventListener('mouseleave', handleMouseLeaveSubmenuTrigger);
    changeTypeItem?.addEventListener('mouseenter', handleMouseEnterSubmenuTrigger);
    changeTypeItem?.addEventListener('mouseleave', handleMouseLeaveSubmenuTrigger);

    mainMenuElement.removeEventListener('mouseleave', handleMouseLeaveMainMenu);
    mainMenuElement.addEventListener('mouseleave', handleMouseLeaveMainMenu);

    document.removeEventListener('keydown', handleKeyDown);
    document.addEventListener('keydown', handleKeyDown);

    setTimeout(() => {
        document.addEventListener('click', handleClickOutside, { capture: true, once: true });
    }, 0);
}

export function hideHandleContextMenu() {
    hideBlockTypeSubmenu();
    hideTooltip();
    document.removeEventListener('keydown', handleKeyDown);

    if (mainMenuElement) {
        mainMenuElement.style.display = 'none';
        mainMenuElement.removeEventListener('click', handleMenuItemClick);
        mainMenuElement.removeEventListener('mouseleave', handleMouseLeaveMainMenu);
        const changeTypeItem = mainMenuElement.querySelector('.handle-menu-item[data-action="change-type"]');
        changeTypeItem?.removeEventListener('mouseenter', handleMouseEnterSubmenuTrigger);
        changeTypeItem?.removeEventListener('mouseleave', handleMouseLeaveSubmenuTrigger);
    }
    isMainMenuVisible = false;
    targetBlockElement = null;
    currentSelectedIndex = -1;
}

export function isHandleContextMenuActive() {
    return isMainMenuVisible;
}