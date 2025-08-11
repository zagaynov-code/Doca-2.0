import { getAllDocuments, CURRENT_USER_NAME } from './state.js';
import { loadDocument } from './documentManager.js';

let menuElement = null;
let isVisible = false;

function createInboxMenuDOM() {
    if (document.getElementById('inbox-menu')) return;

    menuElement = document.createElement('div');
    menuElement.id = 'inbox-menu';
    menuElement.className = 'inbox-menu';

    const header = document.createElement('div');
    header.className = 'inbox-menu-header';
    header.textContent = 'Входящие';
    menuElement.appendChild(header);

    const tabContainer = document.createElement('div');
    tabContainer.className = 'inbox-menu-tabs';
    
    const allTab = document.createElement('button');
    allTab.className = 'inbox-menu-tab active';
    allTab.dataset.tab = 'all';
    allTab.textContent = 'Все';
    
    const mentionsTab = document.createElement('button');
    mentionsTab.className = 'inbox-menu-tab';
    mentionsTab.dataset.tab = 'mentions';
    mentionsTab.textContent = 'Упоминания';

    tabContainer.appendChild(allTab);
    tabContainer.appendChild(mentionsTab);
    menuElement.appendChild(tabContainer);

    const contentContainer = document.createElement('div');
    contentContainer.className = 'inbox-menu-content';
    
    const allContent = document.createElement('div');
    allContent.className = 'inbox-menu-content-pane active';
    allContent.dataset.pane = 'all';
    
    const mentionsContent = document.createElement('div');
    mentionsContent.className = 'inbox-menu-content-pane';
    mentionsContent.dataset.pane = 'mentions';

    contentContainer.appendChild(allContent);
    contentContainer.appendChild(mentionsContent);
    menuElement.appendChild(contentContainer);

    document.body.appendChild(menuElement);

    tabContainer.addEventListener('click', (event) => {
        const button = event.target.closest('.inbox-menu-tab');
        if (!button) return;

        menuElement.querySelectorAll('.inbox-menu-tab').forEach(tab => tab.classList.remove('active'));
        menuElement.querySelectorAll('.inbox-menu-content-pane').forEach(pane => pane.classList.remove('active'));

        button.classList.add('active');
        const pane = menuElement.querySelector(`.inbox-menu-content-pane[data-pane="${button.dataset.tab}"]`);
        if (pane) {
            pane.classList.add('active');
        }
    });
}

function findMentions() {
    const allDocs = getAllDocuments();
    const mentions = [];
    const userTag = `@${CURRENT_USER_NAME}`;

    allDocs.forEach(doc => {
        if (doc.comments) {
            doc.comments.forEach(comment => {
                if (comment.replies) {
                    comment.replies.forEach(reply => {
                        const isReplyToCurrentUser = comment.author === CURRENT_USER_NAME && reply.author !== CURRENT_USER_NAME;
                        const isMentioned = reply.text.includes(userTag);

                        if (isReplyToCurrentUser || isMentioned) {
                            mentions.push({
                                docId: doc.id,
                                docTitle: doc.title,
                                author: reply.author,
                                text: reply.text,
                                timestamp: reply.timestamp,
                                commentId: comment.id,
                                replyId: reply.id
                            });
                        }
                    });
                }
            });
        }
    });

    return mentions.sort((a, b) => b.timestamp - a.timestamp);
}

function populateInboxMenu() {
    if (!menuElement) return;

    const mentions = findMentions();
    const mentionsPane = menuElement.querySelector('.inbox-menu-content-pane[data-pane="mentions"]');
    const allPane = menuElement.querySelector('.inbox-menu-content-pane[data-pane="all"]');

    if (!mentionsPane || !allPane) return;

    mentionsPane.innerHTML = '';
    allPane.innerHTML = ''; 

    if (mentions.length === 0) {
        mentionsPane.innerHTML = '<div class="inbox-menu-empty">Нет упоминаний</div>';
    } else {
        mentions.forEach(mention => {
            mentionsPane.appendChild(createNotificationItem(mention));
        });
    }
    
    allPane.innerHTML = '<div class="inbox-menu-empty">Раздел в разработке</div>';
}


function createNotificationItem(data) {
    const item = document.createElement('div');
    item.className = 'inbox-notification-item';
    item.dataset.docId = data.docId;

    const text = document.createElement('div');
    text.className = 'inbox-notification-text';
    text.innerHTML = `<b>${data.author}</b> упомянул вас в документе <b>${data.docTitle}</b>`;

    const snippet = document.createElement('div');
    snippet.className = 'inbox-notification-snippet';
    snippet.textContent = data.text;

    item.appendChild(text);
    item.appendChild(snippet);

    item.addEventListener('click', () => {
        loadDocument(data.docId);
        hideMenu();
    });

    return item;
}

function positionMenu(anchorElement) {
    const anchorRect = anchorElement.getBoundingClientRect();
    menuElement.style.display = 'block';
    const menuRect = menuElement.getBoundingClientRect();

    let top = anchorRect.top;
    let left = anchorRect.right + 10;

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    if (left + menuRect.width > viewportWidth - 10) {
        left = anchorRect.left - menuRect.width - 10;
    }
    if (top + menuRect.height > viewportHeight - 10) {
        top = viewportHeight - menuRect.height - 10;
    }
    if (top < 10) {
        top = 10;
    }

    menuElement.style.top = `${top}px`;
    menuElement.style.left = `${left}px`;
}

function handleClickOutside(event) {
    if (isVisible && menuElement && !menuElement.contains(event.target) && !event.target.closest('#inbox-button')) {
        hideMenu();
    }
}

export function showMenu(anchorElement) {
    if (isVisible) {
        hideMenu();
        return;
    }
    createInboxMenuDOM();
    populateInboxMenu();
    positionMenu(anchorElement);
    isVisible = true;
    document.addEventListener('mousedown', handleClickOutside, true);
}

export function hideMenu() {
    if (!isVisible) return;
    if (menuElement) {
        menuElement.style.display = 'none';
    }
    isVisible = false;
    document.removeEventListener('mousedown', handleClickOutside, true);
}

export function initializeInboxMenu() {
    createInboxMenuDOM();
}