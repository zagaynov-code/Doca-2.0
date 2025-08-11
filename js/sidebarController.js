import { editorArea, mainContent, docList } from './domElements.js';
import { getAllDocuments, getActiveDocId, getDocumentById } from './state.js';
import { loadDocument } from './documentManager.js';
import { showTooltip, hideTooltip } from './textContextMenuController.js';
import { showMenu as showDocContextMenu, initializeDocContextMenu } from './docContextMenuController.js';
import { showMenu as showReactionMenu } from './reactionMenuController.js';
import { showMenu as showInboxMenu } from './inboxMenuController.js';

let tooltipTimeoutId = null;
const TOOLTIP_SHOW_DELAY = 400;

function displayDocumentTitle(docId) {
    const doc = getDocumentById(docId);
    const currentDocTitleElement = document.getElementById('current-doc-title');
    if (currentDocTitleElement) {
        if (doc) {
            currentDocTitleElement.innerText = doc.title;
            currentDocTitleElement.removeAttribute('data-placeholder-active');
            if (doc.title === '' || doc.title === `Без названия ${doc.id}`) {
               if(currentDocTitleElement.innerText.trim() === '') {
                   currentDocTitleElement.setAttribute('data-placeholder-active', 'true');
               }
            }
        } else {
            currentDocTitleElement.innerText = '';
            currentDocTitleElement.setAttribute('placeholder', 'Документ не выбран');
            currentDocTitleElement.setAttribute('data-placeholder-active', 'true');
        }
    }
}

function createDocListItemElement(doc) {
    const listItem = document.createElement('li');
    listItem.className = 'document-item';
    listItem.setAttribute('data-id', String(doc.id));

    const iconWrapper = document.createElement('div');
    iconWrapper.className = 'doc-icon-wrapper';

    const iconContainer = document.createElement('span');
    iconContainer.className = 'doc-icon';

    if (doc.icon) {
        iconContainer.innerHTML = doc.icon;
        iconContainer.classList.add('doc-icon-emoji');
    } else {
        iconContainer.innerHTML = `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><g id="Ducument"><path id="Rectangle 68" d="M19.5 8.5L13 2M19.5 8.5V14.5C19.5 17.7875 19.5 19.4312 18.592 20.5376C18.4258 20.7401 18.2401 20.9258 18.0376 21.092C16.9312 22 15.2875 22 12 22V22C8.71252 22 7.06878 22 5.96243 21.092C5.75989 20.9258 5.57418 20.7401 5.40796 20.5376C4.5 19.4312 4.5 17.7875 4.5 14.5V10C4.5 6.22876 4.5 4.34315 5.67157 3.17157C6.84315 2 8.72876 2 12.5 2L13 2M19.5 8.5H18C15.643 8.5 14.4645 8.5 13.7322 7.76777C13 7.03553 13 5.85702 13 3.5V2" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path id="Vector 5" d="M8.5 15.75H12.25M8.5 12H16" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`;
    }
    
    iconWrapper.appendChild(iconContainer);
    iconWrapper.addEventListener('click', (e) => {
        e.stopPropagation();
        showReactionMenu(iconWrapper, doc.id, 'doc-icon');
    });

    const titleSpan = document.createElement('span');
    titleSpan.className = 'doc-title-text';
    titleSpan.textContent = doc.title;

    const settingsWrapper = document.createElement('div');
    settingsWrapper.className = 'doc-settings-wrapper';

    const settingsButton = document.createElement('button');
    settingsButton.className = 'doc-settings-button';
    settingsButton.innerHTML = `<img src="Icons/Menu.svg" alt="Настройки">`;
    settingsButton.setAttribute('aria-label', `Настройки для ${doc.title}`);
    
    settingsWrapper.appendChild(settingsButton);

    listItem.appendChild(iconWrapper);
    listItem.appendChild(titleSpan);
    listItem.appendChild(settingsWrapper);

    settingsWrapper.addEventListener('click', (e) => {
        e.stopPropagation();
        showDocContextMenu(doc.id, e);
    });

    listItem.addEventListener('click', () => {
        if (getActiveDocId() !== doc.id) {
            loadDocument(doc.id);
        }
    });

    return listItem;
}

export function setActiveDocumentListItem(targetItemId) {
    if (!docList) return;
    docList.querySelectorAll('.document-item').forEach(item => item.classList.remove('active'));
    if (targetItemId !== null) {
        const targetItem = docList.querySelector(`.document-item[data-id='${targetItemId}']`);
        if (targetItem) {
            targetItem.classList.add('active');
            targetItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }
}

function toggleSidebar(expand) {
    const appWrapper = document.querySelector('.app-wrapper');
    if (appWrapper) {
        appWrapper.classList.toggle('sidebar-expanded', expand);
    }
}

export function renderInitialDocList() {
    if (!docList) {
        return;
    }
    docList.innerHTML = '';
    const documents = getAllDocuments();
    const currentActiveId = getActiveDocId();

    if (documents.length === 0) {
        displayDocumentTitle(null);
        if (editorArea) {
            editorArea.innerHTML = '<p class="editor-placeholder">Создайте свой первый документ!</p>';
        }
        return;
    }

    documents.forEach(doc => {
        docList.appendChild(createDocListItemElement(doc));
    });

    const initialDocId = (currentActiveId !== null && documents.some(d => d.id === currentActiveId)) ?
        currentActiveId :
        documents[0].id;

    loadDocument(initialDocId);
}

export function addDocToListUI(doc) {
    if (docList) {
        const newDocElement = createDocListItemElement(doc);
        if (newDocElement) {
            docList.appendChild(newDocElement);
        }
    }
}

export function initializeSidebarControls() {
    const openButton = document.getElementById('sidebar-open-button');
    const closeButton = document.getElementById('sidebar-close-button');
    const addNewDocButton = document.getElementById('add-new-doc-btn');
    const trashButton = document.getElementById('trash-button');
    const helpButton = document.getElementById('help-button');
    const inboxButton = document.getElementById('inbox-button');
    
    if (openButton) {
        openButton.addEventListener('click', () => toggleSidebar(true));
    }
    
    if (closeButton) {
        closeButton.addEventListener('click', () => toggleSidebar(false));
        closeButton.addEventListener('mouseover', (event) => {
            showTooltip(event.currentTarget, { text: 'Закрыть панель', position: 'right' });
        });
        closeButton.addEventListener('mouseout', hideTooltip);
    }

    if (addNewDocButton) {
        addNewDocButton.addEventListener('mouseover', (event) => {
            showTooltip(event.currentTarget, { text: 'Создать документ', position: 'right' });
        });
        addNewDocButton.addEventListener('mouseout', hideTooltip);
    }

    if (trashButton) {
        trashButton.addEventListener('mouseover', (event) => {
            showTooltip(event.currentTarget, { text: 'Корзина', position: 'top' });
        });
        trashButton.addEventListener('mouseout', hideTooltip);
    }

    if (helpButton) {
        helpButton.addEventListener('mouseover', (event) => {
            showTooltip(event.currentTarget, { text: 'Помощь', position: 'top' });
        });
        helpButton.addEventListener('mouseout', hideTooltip);
    }

    if (inboxButton) {
        inboxButton.addEventListener('click', (e) => {
            e.stopPropagation();
            showInboxMenu(inboxButton);
        });
    }

    initializeDocContextMenu();
}