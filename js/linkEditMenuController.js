import { editorArea } from './domElements.js';
import { hideMenu as hideTextContextMenu } from './textContextMenuController.js';
import { hideMenu as hideLinkHoverMenu } from './linkHoverMenuController.js';
import { isValidURL, normalizeBlocks, getSelectedHtml as getSelectedHtmlUtil } from './utils.js';
import { INTERNAL_LINK_PREFIX } from './config.js';
import { getSuggestEditMode, getActiveDocId } from './state.js';
import { recordSuggestion } from './suggestions/suggestionManager.js';
import { debouncedSave } from './documentManager.js';

let linkEditMenuElement = null;
let linkEditTextInput = null;
let linkEditUrlInput = null;
let currentLinkElement = null;
let originalRangeForMenu = null;

const LINK_EDIT_MENU_ID = 'link-edit-menu';

function createLinkEditMenuDOM() {
    if (document.getElementById(LINK_EDIT_MENU_ID)) return;

    linkEditMenuElement = document.createElement('div');
    linkEditMenuElement.id = LINK_EDIT_MENU_ID;
    linkEditMenuElement.className = 'link-edit-menu';
    linkEditMenuElement.style.display = 'none';
    linkEditMenuElement.style.position = 'absolute';

    const textSection = document.createElement('div');
    textSection.className = 'link-edit-section';
    linkEditTextInput = document.createElement('input');
    linkEditTextInput.type = 'text';
    linkEditTextInput.id = 'link-edit-text-input';
    linkEditTextInput.className = 'link-edit-input';
    linkEditTextInput.placeholder = 'Текст ссылки';
    textSection.appendChild(linkEditTextInput);

    const urlSection = document.createElement('div');
    urlSection.className = 'link-edit-section';
    linkEditUrlInput = document.createElement('input');
    linkEditUrlInput.type = 'text';
    linkEditUrlInput.id = 'link-edit-url-input';
    linkEditUrlInput.className = 'link-edit-input';
    linkEditUrlInput.placeholder = 'Ссылка';
    urlSection.appendChild(linkEditUrlInput);

    const controlsDiv = document.createElement('div');
    controlsDiv.className = 'link-edit-controls';

    const removeButton = document.createElement('button');
    removeButton.id = 'link-edit-menu-remove';
    removeButton.textContent = 'Удалить';
    removeButton.className = 'link-edit-button remove';

    const applyButton = document.createElement('button');
    applyButton.id = 'link-edit-menu-apply';
    applyButton.textContent = 'Применить';
    applyButton.className = 'link-edit-button apply';

    controlsDiv.appendChild(removeButton);
    controlsDiv.appendChild(applyButton);

    linkEditMenuElement.appendChild(textSection);
    linkEditMenuElement.appendChild(urlSection);
    linkEditMenuElement.appendChild(controlsDiv);

    document.body.appendChild(linkEditMenuElement);

    linkEditUrlInput.addEventListener('keydown', handleInputKeydown);
    linkEditTextInput.addEventListener('keydown', handleInputKeydown);
    applyButton.addEventListener('click', applyChanges);
    removeButton.addEventListener('click', removeCurrentLink);
    
    linkEditUrlInput.addEventListener('focus', () => linkEditUrlInput.classList.add('focused'));
    linkEditUrlInput.addEventListener('blur', () => linkEditUrlInput.classList.remove('focused'));
    linkEditTextInput.addEventListener('focus', () => linkEditTextInput.classList.add('focused'));
    linkEditTextInput.addEventListener('blur', () => linkEditTextInput.classList.remove('focused'));

    linkEditMenuElement.addEventListener('mousedown', e => e.stopPropagation());
}

function handleInputKeydown(event) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        event.stopPropagation();
        event.target.select();
        return;
    }

    if (event.key === 'Enter') {
        event.preventDefault();
        applyChanges();
    } else if (event.key === 'Escape') {
        event.preventDefault();
        hideMenu();
    }
}

function applyChanges() {
    if (!currentLinkElement || !originalRangeForMenu) {
        hideMenu();
        return;
    }

    let newUrl = linkEditUrlInput.value.trim();
    const newText = linkEditTextInput.value.trim();
    const oldUrl = currentLinkElement.getAttribute('href');
    const oldText = currentLinkElement.textContent;

    if (!newUrl) {
        linkEditUrlInput.focus();
        return;
    }
    if (!newUrl.startsWith('http://') && !newUrl.startsWith('https://') && !newUrl.startsWith(INTERNAL_LINK_PREFIX) && !newUrl.startsWith('mailto:') && !newUrl.startsWith('tel:')) {
        newUrl = 'https://' + newUrl;
    }
    if (!isValidURL(newUrl) && !newUrl.startsWith(INTERNAL_LINK_PREFIX)) {
        alert('Пожалуйста, введите корректный URL.');
        linkEditUrlInput.focus();
        return;
    }

    const isSuggestActive = getSuggestEditMode();
    const blockElement = currentLinkElement.closest('.editor-block');
    const blockId = blockElement?.dataset.blockId;

    const originalLinkOuterHtml = currentLinkElement.outerHTML;
    let modifiedLinkElement = currentLinkElement.cloneNode(true);
    
    let urlChanged = oldUrl !== newUrl;
    let textChanged = oldText !== newText && newText !== "";

    if (!urlChanged && !textChanged) {
        hideMenu();
        return;
    }

    if (urlChanged) {
        modifiedLinkElement.setAttribute('href', newUrl);
    }
    if (textChanged) {
        modifiedLinkElement.textContent = newText;
    } else if (!textChanged && newText === "" && oldText !== "") {
        modifiedLinkElement.textContent = oldText;
    }


    const newLinkOuterHtml = modifiedLinkElement.outerHTML;
    let metadata = { type: 'format', formatName: 'Ссылка' };

    if (urlChanged && textChanged) {
        metadata.action = 'changeLinkUrlAndText';
        metadata.oldUrl = oldUrl;
        metadata.oldLinkText = oldText;
        metadata.newUrl = newUrl;
        metadata.newLinkText = modifiedLinkElement.textContent;
    } else if (urlChanged) {
        metadata.action = 'changeLinkUrl';
        metadata.oldUrl = oldUrl;
        metadata.newUrl = newUrl;
        metadata.linkText = modifiedLinkElement.textContent;
    } else if (textChanged) {
        metadata.action = 'changeLinkText';
        metadata.oldLinkText = oldText;
        metadata.newLinkText = newText;
        metadata.url = oldUrl;
    }

    if (isSuggestActive && blockId) {
        const rangeForSuggestion = document.createRange();
        rangeForSuggestion.selectNode(currentLinkElement);

        recordSuggestion(blockId, originalLinkOuterHtml, newLinkOuterHtml, rangeForSuggestion, metadata);
        debouncedSave();
    } else {
        if (urlChanged) currentLinkElement.setAttribute('href', newUrl);
        if (textChanged) currentLinkElement.textContent = newText;
        else if (!textChanged && newText === "" && oldText !== "") currentLinkElement.textContent = oldText;

        const affectedBlocks = new Set();
        if (blockElement) affectedBlocks.add(blockElement);
        if (affectedBlocks.size > 0) normalizeBlocks(affectedBlocks);
        debouncedSave();
    }

    hideMenu();
}

function removeCurrentLink() {
    if (!currentLinkElement || !originalRangeForMenu) {
        hideMenu();
        return;
    }

    const isSuggestActive = getSuggestEditMode();
    const blockElement = currentLinkElement.closest('.editor-block');
    const blockId = blockElement?.dataset.blockId;

    const originalLinkOuterHtml = currentLinkElement.outerHTML;
    const linkTextContent = currentLinkElement.textContent;

    if (isSuggestActive && blockId) {
        const rangeForSuggestion = document.createRange();
        rangeForSuggestion.selectNode(currentLinkElement);

        recordSuggestion(blockId, originalLinkOuterHtml, linkTextContent, rangeForSuggestion, {
            type: 'format',
            action: 'removeLink',
            formatName: 'Ссылка',
            originalLinkHtml: originalLinkOuterHtml
        });
        debouncedSave();
    } else {
        const textNode = document.createTextNode(linkTextContent);
        currentLinkElement.parentNode.replaceChild(textNode, currentLinkElement);
        
        const selection = window.getSelection();
        if (selection) {
            const newRange = document.createRange();
            newRange.selectNodeContents(textNode);
            newRange.collapse(false);
            selection.removeAllRanges();
            selection.addRange(newRange);
        }
        const affectedBlocks = new Set();
        if (blockElement) affectedBlocks.add(blockElement);
        if (affectedBlocks.size > 0) normalizeBlocks(affectedBlocks);
        debouncedSave();
    }
    hideMenu();
}

export function showMenu(linkElement, eventOrRange) {
    if (!linkEditMenuElement) createLinkEditMenuDOM();
    hideTextContextMenu();
    hideLinkHoverMenu(true);

    currentLinkElement = linkElement;
    
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
        originalRangeForMenu = selection.getRangeAt(0).cloneRange();
    } else {
        originalRangeForMenu = document.createRange();
        originalRangeForMenu.selectNode(currentLinkElement);
    }


    linkEditTextInput.value = linkElement.textContent || '';
    linkEditUrlInput.value = linkElement.getAttribute('href') || '';

    linkEditMenuElement.dataset.targetLinkId = linkElement.dataset.internalId || '';
    linkEditMenuElement.style.display = 'block';

    const linkRect = linkElement.getBoundingClientRect();
    const menuRect = linkEditMenuElement.getBoundingClientRect();

    let top = linkRect.bottom + window.scrollY + 5;
    let left = linkRect.left + window.scrollX + (linkRect.width / 2) - (menuRect.width / 2);

    if (left < 10) left = 10;
    if (left + menuRect.width > window.innerWidth - 10) left = window.innerWidth - menuRect.width - 10;
    if (top + menuRect.height > window.innerHeight + window.scrollY - 10) {
        top = linkRect.top + window.scrollY - menuRect.height - 5;
    }
     if (top < window.scrollY + 5) top = window.scrollY + 5;

    linkEditMenuElement.style.top = `${top}px`;
    linkEditMenuElement.style.left = `${left}px`;

    setTimeout(() => linkEditUrlInput.focus(), 0);

    document.addEventListener('mousedown', handleClickOutsideEditMenu, true);
}

export function hideMenu() {
    if (linkEditMenuElement && linkEditMenuElement.style.display !== 'none') {
        linkEditMenuElement.style.display = 'none';
    }
    document.removeEventListener('mousedown', handleClickOutsideEditMenu, true);
    currentLinkElement = null;
    originalRangeForMenu = null;
}

function handleClickOutsideEditMenu(event) {
    if (linkEditMenuElement && !linkEditMenuElement.contains(event.target) &&
        currentLinkElement && !currentLinkElement.contains(event.target)) {
        const textContextMenu = document.getElementById('text-context-menu');
        if (textContextMenu && textContextMenu.contains(event.target) && event.target.closest('button[data-action="createLink"]')) {
            return;
        }
        hideMenu();
    }
}

export function isLinkEditMenuVisible() {
    return linkEditMenuElement && linkEditMenuElement.style.display !== 'none';
}

export function initializeLinkEditMenu() {
    createLinkEditMenuDOM();
}