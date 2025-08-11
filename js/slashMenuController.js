import { editorArea } from './domElements.js';
import { changeBlockType } from './blockFormatter.js';
import { focusAtStart } from './utils.js';
import { getEditableContentElement, updatePlaceholderVisibility } from './blockUtils.js';
import { showImageMenu } from './imageMenuController.js';
import { getSuggestEditMode } from './state.js';
import { recordSuggestion } from './suggestions/suggestionManager.js';
import { getBlockDataRecursive } from './eventHandlers/dragAndDropHandler.js';


let menuElement = null;
let targetBlockElement = null;
let currentSelectedIndex = -1;
let menuItemsData = [];

export const blockTypes = [
    { type: 'image',   label: 'Изображение',        iconHtml: '<img src="Icons/Image.svg" alt="Изображение">',      markdownHint: '' },
    { type: 'quote',   label: 'Цитата',             iconHtml: '<img src="Icons/Quote.svg" alt="Цитата">',         markdownHint: '"' },
    { type: 'callout', label: 'Примечание',         iconHtml: '<img src="Icons/Callout.svg" alt="Примечание">',     markdownHint: '!' },
    { type: 'h1',      label: 'Заголовок 1',        iconHtml: '<img src="Icons/H1.svg" alt="Заголовок 1">',        markdownHint: '#' },
    { type: 'h2',      label: 'Заголовок 2',        iconHtml: '<img src="Icons/H2.svg" alt="Заголовок 2">',        markdownHint: '##' },
    { type: 'h3',      label: 'Заголовок 3',        iconHtml: '<img src="Icons/H3.svg" alt="Заголовок 3">',        markdownHint: '###' },
    { type: 'todo',    label: 'Список задач',       iconHtml: '<img src="Icons/To-do List.svg" alt="Список задач">', markdownHint: '[]' },
    { type: 'toggle',  label: 'Выпадающий список',  iconHtml: '<img src="Icons/Toggle List.svg" alt="Выпадающий список">', markdownHint: '>' },
    { type: 'li',      listType: 'ol', label: 'Нумерованный список',  iconHtml: '<img src="Icons/Numbered List.svg" alt="Нумерованный список">',  markdownHint: '1.' },
    { type: 'li',      listType: 'ul', label: 'Маркированный список', iconHtml: '<img src="Icons/Bulleted List.svg" alt="Маркированный список">', markdownHint: '-' },
];

function ensureMenuElement() {
    if (!menuElement) {
        menuElement = document.createElement('div');
        menuElement.id = 'slash-command-menu';
        menuElement.className = 'slash-menu';
        menuElement.style.display = 'none';
        menuElement.setAttribute('tabindex', '-1');
        document.body.appendChild(menuElement);
    }
}

function updateHighlight() {
    const items = menuElement.querySelectorAll('.slash-menu-item');
    items.forEach((item, index) => {
        item.classList.toggle('selected', index === currentSelectedIndex);
        if (index === currentSelectedIndex) {
            item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    });
}

function clearBlockPlaceholder() {
    if (targetBlockElement && document.body.contains(targetBlockElement)) {
        const contentElement = getEditableContentElement(targetBlockElement);
        if (contentElement && contentElement.classList.contains('is-slash-placeholder')) {
            contentElement.classList.remove('is-slash-placeholder');
            contentElement.innerHTML = '';
            updatePlaceholderVisibility(targetBlockElement);
        }
    }
}

function selectCurrentItem() {
    if (currentSelectedIndex >= 0 && currentSelectedIndex < menuItemsData.length) {
        const selectedData = menuItemsData[currentSelectedIndex];

        if (targetBlockElement) {
            clearBlockPlaceholder();
            
            const suggestMode = getSuggestEditMode();
            const isListType = selectedData.type === 'li' || selectedData.type === 'todo';

            if (suggestMode && isListType) {
                const originalFullBlockData = getBlockDataRecursive(targetBlockElement);
                const changedBlock = changeBlockType(targetBlockElement, selectedData.type, selectedData.listType || null, { focus: true });
                
                if (changedBlock && originalFullBlockData) {
                    const metadata = {
                        originalFullBlockData: originalFullBlockData,
                        isListContinuation: true,
                        listBlockType: selectedData.type,
                        listType: selectedData.listType || null,
                        indentLevel: 0
                    };
                    
                    const newContentEl = getEditableContentElement(changedBlock);
                    if (newContentEl) {
                        const range = document.createRange();
                        range.selectNodeContents(newContentEl);
                        range.collapse(true);
                        recordSuggestion(changedBlock.dataset.blockId, '', '', range, metadata);
                    }
                }
            } else {
                const newBlockElement = changeBlockType(targetBlockElement, selectedData.type, selectedData.listType || null, { focus: true });
                if (selectedData.type === 'image' && newBlockElement) {
                     setTimeout(() => {
                        if (document.body.contains(newBlockElement)) {
                            showImageMenu(newBlockElement);
                        }
                     }, 50);
                }
            }
        }
        hideMenu();
    } else {
        hideMenu();
    }
}

function handleKeyDown(event) {
    if (!menuElement || menuElement.style.display === 'none') { return false; }
    const itemsCount = menuItemsData.length;
    if (itemsCount === 0) return false;

    switch (event.key) {
        case 'ArrowDown': event.preventDefault(); currentSelectedIndex = (currentSelectedIndex + 1) % itemsCount; updateHighlight(); return true;
        case 'ArrowUp': event.preventDefault(); currentSelectedIndex = (currentSelectedIndex - 1 + itemsCount) % itemsCount; updateHighlight(); return true;
        case 'Enter': event.preventDefault(); selectCurrentItem(); return true;
        case 'Escape': event.preventDefault(); hideMenu(); if (targetBlockElement) { const contentEl = getEditableContentElement(targetBlockElement); if (contentEl && document.body.contains(contentEl)) { requestAnimationFrame(() => focusAtStart(contentEl)); } } return true;
        default: return false;
    }
}

function handleItemClick(event) {
    const clickedItem = event.target.closest('.slash-menu-item');
    if (!clickedItem || !menuElement.contains(clickedItem)) return;
    const allItems = Array.from(menuElement.children);
    const index = allItems.indexOf(clickedItem);
    if (index !== -1) { currentSelectedIndex = index; selectCurrentItem(); }
}

function handleClickOutside(event) {
    if (menuElement && menuElement.style.display !== 'none' && !menuElement.contains(event.target) && targetBlockElement && !targetBlockElement.contains(event.target)) {
        hideMenu();
    }
}

export function showMenu(blockElement) {
    if (!blockElement) return;
    if (isMenuActive() && targetBlockElement !== blockElement) { hideMenu(); }
    targetBlockElement = blockElement;
    ensureMenuElement();
    menuElement.innerHTML = '';
    menuItemsData = [];

    blockTypes.forEach(itemData => {
        menuItemsData.push(itemData);
        const menuItem = document.createElement('div');
        menuItem.className = 'slash-menu-item';
        menuItem.dataset.blockType = itemData.type;
        if (itemData.listType) { menuItem.dataset.listType = itemData.listType; }
        const iconSpan = document.createElement('span');
        iconSpan.className = 'slash-menu-icon';
        iconSpan.innerHTML = itemData.iconHtml || '';
        const labelSpan = document.createElement('span');
        labelSpan.className = 'slash-menu-label';
        labelSpan.textContent = itemData.label;
        const hintSpan = document.createElement('span');
        hintSpan.className = 'slash-menu-hint';
        hintSpan.textContent = itemData.markdownHint || '';
        menuItem.appendChild(iconSpan);
        menuItem.appendChild(labelSpan);
        menuItem.appendChild(hintSpan);
        menuElement.appendChild(menuItem);
    });

    const rect = blockElement.getBoundingClientRect();
    const menuTop = window.scrollY + rect.bottom + 2;
    const menuLeft = window.scrollX + rect.left;
    menuElement.style.top = `${menuTop}px`;
    menuElement.style.left = `${menuLeft}px`;
    menuElement.style.display = 'block';
    currentSelectedIndex = 0;
    updateHighlight();
    setTimeout(() => {
        document.addEventListener('click', handleClickOutside, true);
        menuElement.addEventListener('click', handleItemClick);
    }, 0);
}

export function hideMenu() {
    if (menuElement && menuElement.style.display !== 'none') {
        clearBlockPlaceholder();
        menuElement.style.display = 'none';
        targetBlockElement = null;
        currentSelectedIndex = -1;
        menuItemsData = [];
        document.removeEventListener('click', handleClickOutside, true);
        menuElement.removeEventListener('click', handleItemClick);
    } else {
        if (targetBlockElement) { clearBlockPlaceholder(); targetBlockElement = null; }
    }
}

export function isMenuActive() {
    return menuElement && menuElement.style.display !== 'none';
}

export function handleMenuKeyDown(event) {
    return handleKeyDown(event);
}

export function initializeSlashMenu() {
    ensureMenuElement();
}