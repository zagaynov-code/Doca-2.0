import { editorArea } from './domElements.js';
import { hideMenu as hideTextContextMenu } from './textContextMenuController.js';
import { isValidURL, normalizeBlocks, getSelectedHtml as getSelectedHtmlUtil } from './utils.js';
import { INTERNAL_LINK_PREFIX } from './config.js';
import { getSuggestEditMode, getActiveDocId, getAllDocuments } from './state.js';
import { recordSuggestion } from './suggestions/suggestionManager.js';
import { debouncedSave } from './documentManager.js';

let linkMenuElement = null;
let linkInputElement = null;
let resultsListElement = null;
let sectionTitleElement = null;
let urlPreviewElement = null;
let currentRange = null;
let clickOutsideListenerAdded = false;
let currentSelectedIndex = -1;
let filteredDocuments = [];
let currentMode = 'docs';

const LINK_MENU_ID = 'link-input-menu';

function createLinkMenuDOM() {
    if (document.getElementById(LINK_MENU_ID)) return;

    linkMenuElement = document.createElement('div');
    linkMenuElement.id = LINK_MENU_ID;
    linkMenuElement.className = 'link-menu';
    linkMenuElement.style.display = 'none';

    linkInputElement = document.createElement('input');
    linkInputElement.type = 'text';
    linkInputElement.className = 'link-menu-input';
    linkInputElement.placeholder = 'Вставьте ссылку...';

    sectionTitleElement = document.createElement('div');
    sectionTitleElement.className = 'link-menu-section-title';
    sectionTitleElement.textContent = 'Недавние';

    resultsListElement = document.createElement('ul');
    resultsListElement.className = 'link-menu-results';

    urlPreviewElement = document.createElement('div');
    urlPreviewElement.className = 'link-menu-url-preview';
    urlPreviewElement.style.display = 'none';

    linkMenuElement.appendChild(linkInputElement);
    linkMenuElement.appendChild(sectionTitleElement);
    linkMenuElement.appendChild(resultsListElement);
    linkMenuElement.appendChild(urlPreviewElement);

    document.body.appendChild(linkMenuElement);

    linkInputElement.addEventListener('keydown', handleInputKeydown);
    linkInputElement.addEventListener('input', handleInput);
    resultsListElement.addEventListener('click', handleResultClick);
    urlPreviewElement.addEventListener('click', handleUrlPreviewClick);
    linkMenuElement.addEventListener('mousedown', e => e.stopPropagation());
}

function getDomainName(urlString) {
    try {
        if (!urlString.startsWith('http://') && !urlString.startsWith('https://')) {
            urlString = 'https://' + urlString;
        }
        const url = new URL(urlString);
        return url.hostname;
    } catch (e) {
        return urlString.split('/')[0];
    }
}

function applyLink(url, text) {
    if (!currentRange) {
        hideMenu();
        return;
    }

    const selection = window.getSelection();
    if (selection) {
        selection.removeAllRanges();
        selection.addRange(currentRange);
    }

    const isSuggestActive = getSuggestEditMode();
    const blockElement = currentRange.commonAncestorContainer.nodeType === Node.ELEMENT_NODE ?
        currentRange.commonAncestorContainer.closest('.editor-block') :
        currentRange.commonAncestorContainer.parentElement?.closest('.editor-block');
    const blockId = blockElement?.dataset.blockId;

    const originalHtml = getSelectedHtmlUtil(currentRange);
    const linkText = text || originalHtml.trim() || url;
    const linkId = `link-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    const newHtml = `<a href="${url}" data-internal-id="${linkId}" target="_blank" rel="noopener noreferrer">${linkText}</a>`;

    const metadata = {
        type: 'format',
        formatName: 'Ссылка',
        action: 'addLink',
        url: url,
        linkText: linkText
    };

    if (isSuggestActive && blockId) {
        recordSuggestion(blockId, originalHtml, newHtml, currentRange.cloneRange(), metadata);
    } else {
        if (selection && selection.rangeCount > 0) {
            if (!currentRange.collapsed) {
                currentRange.deleteContents();
            }
            const linkNode = document.createElement('a');
            linkNode.href = url;
            linkNode.textContent = linkText;
            linkNode.target = '_blank';
            linkNode.rel = 'noopener noreferrer';
            linkNode.dataset.internalId = linkId;
            currentRange.insertNode(linkNode);
            currentRange.setStartAfter(linkNode);
            currentRange.collapse(true);
            selection.removeAllRanges();
            selection.addRange(currentRange);
        }
    }

    debouncedSave();
    hideMenu();
}

function handleInputKeydown(event) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        event.stopPropagation();
        event.target.select();
        return;
    }
    
    switch (event.key) {
        case 'Enter':
            event.preventDefault();
            if (currentMode === 'url') {
                let url = linkInputElement.value.trim();
                if (url) {
                    if (!url.startsWith('http://') && !url.startsWith('https://') && !url.startsWith(INTERNAL_LINK_PREFIX) && !url.startsWith('mailto:') && !url.startsWith('tel:')) {
                        url = 'https://' + url;
                    }
                    if (isValidURL(url) || url.startsWith(INTERNAL_LINK_PREFIX)) {
                        applyLink(url, '');
                    } else {
                        alert('Пожалуйста, введите корректный URL.');
                    }
                }
            } else if (currentMode === 'docs' && currentSelectedIndex > -1 && filteredDocuments[currentSelectedIndex]) {
                const doc = filteredDocuments[currentSelectedIndex];
                const url = `${INTERNAL_LINK_PREFIX}${doc.id}`;
                applyLink(url, doc.title);
            }
            break;
        case 'ArrowDown':
            if (currentMode === 'docs') {
                event.preventDefault();
                if (currentSelectedIndex < filteredDocuments.length - 1) {
                    currentSelectedIndex++;
                    updateHighlight();
                }
            }
            break;
        case 'ArrowUp':
            if (currentMode === 'docs') {
                event.preventDefault();
                if (currentSelectedIndex > 0) {
                    currentSelectedIndex--;
                    updateHighlight();
                }
            }
            break;
        case 'Escape':
            event.preventDefault();
            hideMenu();
            break;
    }
}

function handleInput() {
    const query = linkInputElement.value.trim();
    if (isValidURL(query)) {
        showUrlPreview(query);
    } else {
        showDocumentList(query);
    }
}

function handleResultClick(event) {
    const li = event.target.closest('li');
    if (li && li.dataset.docId) {
        const docId = li.dataset.docId;
        const doc = getAllDocuments().find(d => String(d.id) === docId);
        if (doc) {
            const url = `${INTERNAL_LINK_PREFIX}${doc.id}`;
            applyLink(url, doc.title);
        }
    }
}

function handleUrlPreviewClick() {
    let url = linkInputElement.value.trim();
    if (url) {
        if (!url.startsWith('http://') && !url.startsWith('https://')) {
            url = 'https://' + url;
        }
        applyLink(url, '');
    }
}

function showDocumentList(query) {
    currentMode = 'docs';
    sectionTitleElement.style.display = 'block';
    resultsListElement.style.display = 'block';
    urlPreviewElement.style.display = 'none';
    filterDocuments(query);
}

function showUrlPreview(url) {
    currentMode = 'url';
    sectionTitleElement.style.display = 'none';
    resultsListElement.style.display = 'none';
    urlPreviewElement.style.display = 'flex';

    const domain = getDomainName(url);
    const globeIconSVG = `
        <svg class="link-preview-icon-svg" width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22Z" stroke="#2291FF" stroke-width="1.5"/>
            <path d="M12 22C14.2091 22 16 17.5228 16 12C16 6.47715 14.2091 2 12 2C9.79086 2 8 6.47715 8 12C8 17.5228 9.79086 22 12 22Z" stroke="#2291FF" stroke-width="1.5"/>
            <path d="M2 12H22" stroke="#2291FF" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
    `;

    urlPreviewElement.innerHTML = `
        <div class="link-preview-icon-container">
            ${globeIconSVG}
        </div>
        <div class="link-preview-text-container">
            <span class="link-preview-title">${domain}</span>
            <span class="link-preview-subtitle">Ссылка на страницу</span>
        </div>
    `;
}

function filterDocuments(query) {
    const lowerCaseQuery = query.toLowerCase().trim();
    const allDocs = getAllDocuments();

    if (!lowerCaseQuery) {
        filteredDocuments = allDocs;
    } else {
        filteredDocuments = allDocs.filter(doc =>
            doc.title.toLowerCase().includes(lowerCaseQuery)
        );
    }
    populateResults();
}

function populateResults() {
    resultsListElement.innerHTML = '';
    if (filteredDocuments.length === 0) {
        const noResults = document.createElement('div');
        noResults.className = 'link-menu-no-results';
        noResults.textContent = 'Нет совпадений';
        resultsListElement.appendChild(noResults);
    } else {
        filteredDocuments.forEach(doc => {
            const li = document.createElement('li');
            li.dataset.docId = doc.id;
            const icon = document.createElement('img');
            icon.src = 'Icons/Document.svg';
            const text = document.createElement('span');
            text.textContent = doc.title;
            li.appendChild(icon);
            li.appendChild(text);
            resultsListElement.appendChild(li);
        });
    }
    currentSelectedIndex = -1;
    updateHighlight();
}

function updateHighlight() {
    const items = resultsListElement.querySelectorAll('li');
    items.forEach((item, index) => {
        if (index === currentSelectedIndex) {
            item.classList.add('selected');
            item.scrollIntoView({ block: 'nearest' });
        } else {
            item.classList.remove('selected');
        }
    });
}

export function showMenu(anchor, range) {
    if (!range) return;
    if (!linkMenuElement) createLinkMenuDOM();
    hideTextContextMenu();

    currentRange = range.cloneRange();

    linkInputElement.value = '';
    showDocumentList('');

    const anchorRect = range.getBoundingClientRect();
    if (anchorRect.width === 0 && anchorRect.height === 0) {
        const editorRect = editorArea.getBoundingClientRect();
        anchorRect.top = editorRect.top + editorRect.height / 3;
        anchorRect.left = editorRect.left + editorRect.width / 2;
        anchorRect.right = anchorRect.left;
        anchorRect.bottom = anchorRect.top;
    }

    linkMenuElement.style.display = 'block';
    const menuRect = linkMenuElement.getBoundingClientRect();

    let top = anchorRect.bottom + window.scrollY + 5;
    let left = anchorRect.left + window.scrollX;

    if (left < 10) left = 10;
    if (left + menuRect.width > window.innerWidth - 10) left = window.innerWidth - menuRect.width - 10;
    if (top + menuRect.height > window.innerHeight + window.scrollY - 10) {
        top = anchorRect.top + window.scrollY - menuRect.height - 5;
    }
    if (top < window.scrollY + 5) top = window.scrollY + 5;

    linkMenuElement.style.top = `${top}px`;
    linkMenuElement.style.left = `${left}px`;

    setTimeout(() => linkInputElement.focus(), 0);

    if (!clickOutsideListenerAdded) {
        document.addEventListener('mousedown', handleClickOutsideMenu, true);
        clickOutsideListenerAdded = true;
    }
}

export function hideMenu() {
    if (linkMenuElement && linkMenuElement.style.display !== 'none') {
        linkMenuElement.style.display = 'none';
    }
    if (clickOutsideListenerAdded) {
        document.removeEventListener('mousedown', handleClickOutsideMenu, true);
        clickOutsideListenerAdded = false;
    }
    currentRange = null;
    currentSelectedIndex = -1;
    filteredDocuments = [];
}

function handleClickOutsideMenu(event) {
    if (linkMenuElement && !linkMenuElement.contains(event.target) && !event.target.closest('.text-context-menu-button[data-action="createLink"]')) {
        hideMenu();
    }
}

export function isLinkMenuVisible() {
    return linkMenuElement && linkMenuElement.style.display !== 'none';
}

export function initializeLinkMenu() {
    createLinkMenuDOM();
}