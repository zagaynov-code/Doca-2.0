import { triggerReplyToSuggestion } from './suggestionEvents.js';
import { getSuggestionById } from '../state.js';
import { showNotification } from '../utils.js';
import { showTooltip, hideTooltip } from '../textContextMenuController.js';
import { rejectSuggestion, acceptSuggestion } from './suggestionManager.js';

let activeContextMenu = null;
let currentTargetElement = null;

const SUGGESTION_PANEL_CLASS = 'suggestion-panel';

function createContextMenuDOM() {
    const menu = document.createElement('div');
    menu.className = 'comment-action-context-menu';
    menu.id = 'suggestion-action-context-menu';

    const allItems = [
        { action: 'reply', label: 'Ответить', icon: 'Icons/Reply.svg' },
        { action: 'accept', label: 'Принять правку', icon: 'Icons/check.svg' },
        { action: 'reject', label: 'Отклонить правку', icon: 'Icons/cancel.svg' },
    ];

    allItems.forEach(itemData => {
        const menuItem = document.createElement('div');
        menuItem.className = 'comment-context-menu-item';
        menuItem.dataset.action = itemData.action;

        const iconSpan = document.createElement('span');
        iconSpan.className = 'comment-context-menu-icon';
        iconSpan.innerHTML = `<img src="${itemData.icon}" alt="${itemData.label}">`;

        const labelSpan = document.createElement('span');
        labelSpan.className = 'comment-context-menu-label';
        labelSpan.textContent = itemData.label;

        menuItem.appendChild(iconSpan);
        menuItem.appendChild(labelSpan);
        menu.appendChild(menuItem);

        menuItem.addEventListener('mouseover', (e) => {
            showTooltip(e.currentTarget, { text: itemData.label, position: 'right' });
        });
        menuItem.addEventListener('mouseout', () => {
            hideTooltip();
        });
    });

    document.body.appendChild(menu);
    menu.addEventListener('click', handleContextMenuClick);
    return menu;
}

function getContextMenu() {
    let menu = document.getElementById('suggestion-action-context-menu');
    if (!menu) {
        menu = createContextMenuDOM();
    }
    return menu;
}

export function showContextMenu(targetElement, event) {
    hideContextMenu();

    activeContextMenu = getContextMenu();
    currentTargetElement = targetElement;

    const rect = event.target.getBoundingClientRect();
    let top = rect.bottom + window.scrollY + 5;
    let left = rect.left + window.scrollX;

    activeContextMenu.style.display = 'block';

    const menuRect = activeContextMenu.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    if (left + menuRect.width > viewportWidth - 10) {
        left = viewportWidth - menuRect.width - 10;
    }
    if (top + menuRect.height > viewportHeight - 10) {
        top = rect.top + window.scrollY - menuRect.height - 5;
    }
    if (top < 10) top = 10;
    if (left < 10) left = 10;

    activeContextMenu.style.top = `${top}px`;
    activeContextMenu.style.left = `${left}px`;
    activeContextMenu.classList.add('visible');

    document.addEventListener('mousedown', handleClickOutsideContextMenu, true);
}

function handleContextMenuClick(event) {
    const menuItem = event.target.closest('.comment-context-menu-item');
    if (!menuItem || !currentTargetElement) {
        hideContextMenu();
        return;
    }

    event.stopPropagation();

    const action = menuItem.dataset.action;
    const suggestionId = currentTargetElement.dataset.suggestionId;

    if (!suggestionId) {
        hideContextMenu();
        return;
    }

    switch (action) {
        case 'reply':
            triggerReplyToSuggestion(suggestionId);
            break;
        case 'accept':
            acceptSuggestion(suggestionId);
            break;
        case 'reject':
            rejectSuggestion(suggestionId);
            break;
    }
    hideContextMenu();
}

function handleClickOutsideContextMenu(event) {
    if (activeContextMenu && !activeContextMenu.contains(event.target) && !event.target.closest('.suggestion-action-button[data-action="more"]')) {
        hideContextMenu();
    }
}

export function hideContextMenu() {
    if (activeContextMenu) {
        activeContextMenu.classList.remove('visible');
        activeContextMenu.style.display = 'none';
        activeContextMenu = null;
    }
    currentTargetElement = null;
    document.removeEventListener('mousedown', handleClickOutsideContextMenu, true);
}

export function initializeSuggestionActionMenu() {
}