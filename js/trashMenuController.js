import { getDeletedDocuments, updateDocumentInState, removeDocumentFromState } from './state.js';
import * as supabaseClient from './supabaseClient.js';
import { renderInitialDocList } from './sidebarController.js';
import { loadDocument } from './documentManager.js';
import { debounce } from './utils.js';

let menuElement = null;
let searchInputElement = null;
let listElement = null;
let isVisible = false;
let currentSelectedIndex = -1;
let filteredDocuments = [];

function createTrashMenuDOM() {
    if (document.getElementById('trash-menu')) return;

    menuElement = document.createElement('div');
    menuElement.id = 'trash-menu';
    menuElement.className = 'trash-menu';

    searchInputElement = document.createElement('input');
    searchInputElement.type = 'text';
    searchInputElement.placeholder = 'Введите название страницы...';
    searchInputElement.className = 'trash-menu-search-input';

    listElement = document.createElement('ul');
    listElement.className = 'trash-menu-list';

    menuElement.appendChild(searchInputElement);
    menuElement.appendChild(listElement);
    document.body.appendChild(menuElement);

    searchInputElement.addEventListener('input', debounce(handleSearchInput, 200));
    searchInputElement.addEventListener('keydown', (event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
            event.preventDefault();
            event.stopPropagation();
            searchInputElement.select();
        }
    });
    listElement.addEventListener('click', handleListClick);
    menuElement.addEventListener('mousedown', e => e.stopPropagation());
    document.addEventListener('keydown', handleKeyDown);
}

function populateTrashList(filter = '') {
    if (!listElement) return;

    const lowerCaseFilter = filter.toLowerCase().trim();
    const deletedDocs = getDeletedDocuments().sort((a, b) => (b.deletedTimestamp || 0) - (a.deletedTimestamp || 0));

    filteredDocuments = lowerCaseFilter ?
        deletedDocs.filter(doc => doc.title.toLowerCase().includes(lowerCaseFilter)) :
        deletedDocs;

    listElement.innerHTML = '';

    if (filteredDocuments.length === 0) {
        const emptyState = document.createElement('li');
        emptyState.className = 'trash-menu-empty';
        emptyState.textContent = filter ? 'Ничего не найдено' : 'Корзина пуста';
        listElement.appendChild(emptyState);
        return;
    }

    filteredDocuments.forEach(doc => {
        const listItem = document.createElement('li');
        listItem.className = 'trash-menu-item';
        listItem.dataset.id = doc.id;

        const icon = document.createElement('div');
        icon.className = 'trash-item-icon';
        icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><g id="Ducument"><path id="Rectangle 68" d="M19.5 8.5L13 2M19.5 8.5V14.5C19.5 17.7875 19.5 19.4312 18.592 20.5376C18.4258 20.7401 18.2401 20.9258 18.0376 21.092C16.9312 22 15.2875 22 12 22V22C8.71252 22 7.06878 22 5.96243 21.092C5.75989 20.9258 5.57418 20.7401 5.40796 20.5376C4.5 19.4312 4.5 17.7875 4.5 14.5V10C4.5 6.22876 4.5 4.34315 5.67157 3.17157C6.84315 2 8.72876 2 12.5 2L13 2M19.5 8.5H18C15.643 8.5 14.4645 8.5 13.7322 7.76777C13 7.03553 13 5.85702 13 3.5V2" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></g></svg>`;

        const textContainer = document.createElement('div');
        textContainer.className = 'trash-item-text';
        const title = document.createElement('span');
        title.className = 'trash-item-title';
        title.textContent = doc.title;
        const path = document.createElement('span');
        path.className = 'trash-item-path';
        path.textContent = 'Рабочая область';
        textContainer.appendChild(title);
        textContainer.appendChild(path);

        const actionsContainer = document.createElement('div');
        actionsContainer.className = 'trash-item-actions';
        const restoreButton = document.createElement('button');
        restoreButton.className = 'trash-action-button restore';
        restoreButton.innerHTML = `<img src="Icons/restore.svg" alt="Restore">`;
        const deleteButton = document.createElement('button');
        deleteButton.className = 'trash-action-button delete';
        deleteButton.innerHTML = `<img src="Icons/Delete.svg" alt="Delete permanently">`;
        actionsContainer.appendChild(restoreButton);
        actionsContainer.appendChild(deleteButton);

        listItem.appendChild(icon);
        listItem.appendChild(textContainer);
        listItem.appendChild(actionsContainer);
        listElement.appendChild(listItem);
    });
    currentSelectedIndex = -1;
}

async function handleListClick(event) {
    const button = event.target.closest('.trash-action-button');
    if (!button) return;

    const listItem = button.closest('.trash-menu-item');
    const docId = parseInt(listItem.dataset.id, 10);
    if (isNaN(docId)) return;

    if (button.classList.contains('restore')) {
        const success = await supabaseClient.restoreDocumentFromTrash(docId);
        if (success) {
            updateDocumentInState(docId, { status: 'active', deletedTimestamp: null });
            renderInitialDocList();
            populateTrashList(searchInputElement.value);
        }
    } else if (button.classList.contains('delete')) {
        if (confirm(`Вы уверены, что хотите навсегда удалить документ "${listItem.querySelector('.trash-item-title').textContent}"? Это действие нельзя отменить.`)) {
            const success = await supabaseClient.permanentlyDeleteDocument(docId);
            if (success) {
                removeDocumentFromState(docId);
                populateTrashList(searchInputElement.value);
            }
        }
    }
}

async function handleKeyDown(event) {
    if (!isVisible) return;

    switch (event.key) {
        case 'Escape':
            hideMenu();
            break;
        case 'ArrowUp':
        case 'ArrowDown':
            event.preventDefault();
            navigateList(event.key === 'ArrowDown' ? 1 : -1);
            break;
        case 'Enter':
            event.preventDefault();
            if (currentSelectedIndex !== -1) {
                const selectedItem = listElement.children[currentSelectedIndex];
                const docId = parseInt(selectedItem.dataset.id, 10);
                if (!isNaN(docId)) {
                    const success = await supabaseClient.restoreDocumentFromTrash(docId);
                    if (success) {
                        updateDocumentInState(docId, { status: 'active', deletedTimestamp: null });
                        renderInitialDocList();
                        await loadDocument(docId);
                        hideMenu();
                    }
                }
            }
            break;
    }
}

function handleSearchInput(event) {
    populateTrashList(event.target.value);
}

function navigateList(direction) {
    const items = listElement.querySelectorAll('.trash-menu-item');
    if (items.length === 0) return;

    let newIndex = currentSelectedIndex + direction;

    if (newIndex < 0) {
        newIndex = items.length - 1;
    } else if (newIndex >= items.length) {
        newIndex = 0;
    }

    if (currentSelectedIndex !== -1) {
        items[currentSelectedIndex].classList.remove('selected');
    }
    items[newIndex].classList.add('selected');
    items[newIndex].scrollIntoView({ block: 'nearest' });
    currentSelectedIndex = newIndex;
}

function positionMenu(anchorElement) {
    const anchorRect = anchorElement.getBoundingClientRect();
    menuElement.style.display = 'block';
    const menuRect = menuElement.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    let top = anchorRect.bottom + 5;
    let left = anchorRect.left;

    if (left + menuRect.width > viewportWidth - 10) {
        left = viewportWidth - menuRect.width - 10;
    }
    if (top + menuRect.height > viewportHeight - 10) {
        top = anchorRect.top - menuRect.height - 5;
    }

    menuElement.style.top = `${top}px`;
    menuElement.style.left = `${left}px`;
}

function handleClickOutside(event) {
    if (isVisible && menuElement && !menuElement.contains(event.target) && !event.target.closest('#trash-button')) {
        hideMenu();
    }
}

export function showMenu(anchorElement) {
    if (isVisible) {
        hideMenu();
        return;
    }
    if (!menuElement) createTrashMenuDOM();

    isVisible = true;
    populateTrashList();
    positionMenu(anchorElement);
    searchInputElement.focus();
    document.addEventListener('mousedown', handleClickOutside, true);
}

export function hideMenu() {
    if (!isVisible) return;
    isVisible = false;
    if (menuElement) {
        menuElement.style.display = 'none';
    }
    document.removeEventListener('mousedown', handleClickOutside, true);
}

export function initializeTrashMenu() {
    const trashButton = document.getElementById('trash-button');
    if (trashButton) {
        trashButton.addEventListener('click', (e) => {
            e.stopPropagation();
            showMenu(trashButton);
        });
    }
}