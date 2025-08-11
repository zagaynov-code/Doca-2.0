import { docList } from './domElements.js';
import { getActiveDocId, getAllDocuments, updateDocumentInState, getDocumentById } from './state.js';
import * as supabaseClient from './supabaseClient.js';
import { loadDocument } from './documentManager.js';
import { renderInitialDocList } from './sidebarController.js';

let menuElement = null;
let targetDocId = null;

const menuItems = [
    { action: 'rename', label: 'Переименовать', icon: 'Icons/Edit.svg' },
    { action: 'delete', label: 'Удалить', icon: 'Icons/Delete.svg' }
];

function createMenuDOM() {
    if (document.getElementById('doc-context-menu')) return;

    menuElement = document.createElement('div');
    menuElement.id = 'doc-context-menu';
    menuElement.className = 'handle-menu';
    menuElement.style.display = 'none';

    menuItems.forEach(itemData => {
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
        menuElement.appendChild(menuItem);
    });

    document.body.appendChild(menuElement);
    menuElement.addEventListener('click', handleMenuClick);
}

async function handleMenuClick(event) {
    const menuItem = event.target.closest('.handle-menu-item');
    if (!menuItem || !targetDocId) {
        hideMenu();
        return;
    }

    const action = menuItem.dataset.action;
    const docId = parseInt(targetDocId, 10);

    switch (action) {
        case 'rename':
            await enableTitleEditing(docId);
            break;
        case 'delete':
            await deleteDocument(docId);
            break;
    }
    hideMenu();
}

async function deleteDocument(docId) {
    const listItem = docList.querySelector(`.document-item[data-id='${docId}']`);
    if (!listItem) return;

    const currentActiveId = getActiveDocId();
    const documents = getAllDocuments();
    const docIndexToRemove = documents.findIndex(d => d.id === docId);

    const success = await supabaseClient.moveDocumentToTrash(docId);

    if (success) {
        updateDocumentInState(docId, { status: 'deleted', deletedTimestamp: Date.now() });
        listItem.remove();
        if (currentActiveId === docId) {
            const remainingDocs = getAllDocuments();
            if (remainingDocs.length > 0) {
                const newActiveIndex = Math.max(0, docIndexToRemove - 1);
                await loadDocument(remainingDocs[newActiveIndex].id);
            } else {
                await loadDocument(null);
            }
        }
    } else {
        alert("Не удалось удалить документ.");
    }
}

async function enableTitleEditing(docId) {
    const listItem = docList.querySelector(`.document-item[data-id='${docId}']`);
    if (!listItem) return;

    const titleSpan = listItem.querySelector('.doc-title-text');
    if (!titleSpan) return;

    titleSpan.setAttribute('contenteditable', 'true');
    titleSpan.focus();
    document.execCommand('selectAll', false, null);

    const onBlur = async () => {
        titleSpan.setAttribute('contenteditable', 'false');
        const newTitle = titleSpan.textContent.trim() || `Без названия ${docId}`;
        
        await supabaseClient.updateDocument(docId, { title: newTitle });
        updateDocumentInState(docId, { title: newTitle });
        
        if (getActiveDocId() === docId) {
            const mainTitle = document.getElementById('current-doc-title');
            if (mainTitle) mainTitle.textContent = newTitle;
        }
        titleSpan.removeEventListener('blur', onBlur);
        titleSpan.removeEventListener('keydown', onKeydown);
        titleSpan.scrollLeft = 0;
    };

    const onKeydown = (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            titleSpan.blur();
        } else if (e.key === 'Escape') {
            titleSpan.textContent = getDocumentById(docId).title;
            titleSpan.blur();
        } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
            e.preventDefault();
            document.execCommand('selectAll', false, null);
        }
    };

    titleSpan.addEventListener('blur', onBlur);
    titleSpan.addEventListener('keydown', onKeydown);
}


function positionMenu(event) {
    const anchorRect = event.target.getBoundingClientRect();
    menuElement.style.display = 'block';
    const menuRect = menuElement.getBoundingClientRect();

    let top = anchorRect.bottom + window.scrollY + 5;
    let left = anchorRect.left + window.scrollX;

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    if (left + menuRect.width > viewportWidth - 10) {
        left = viewportWidth - menuRect.width - 10;
    }
    if (top + menuRect.height > viewportHeight - 10) {
        top = anchorRect.top + window.scrollY - menuRect.height - 5;
    }

    menuElement.style.top = `${top}px`;
    menuElement.style.left = `${left}px`;
}

function handleClickOutside(event) {
    if (menuElement && menuElement.style.display !== 'none' && !menuElement.contains(event.target) && !event.target.closest('.doc-settings-button')) {
        hideMenu();
    }
}

export function showMenu(docId, event) {
    targetDocId = docId;
    positionMenu(event);
    document.addEventListener('mousedown', handleClickOutside, true);
}

export function hideMenu() {
    if (menuElement) {
        menuElement.style.display = 'none';
    }
    targetDocId = null;
    document.removeEventListener('mousedown', handleClickOutside, true);
}

export function initializeDocContextMenu() {
    createMenuDOM();
}