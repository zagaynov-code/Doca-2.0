import { editorArea, mainContent } from '../domElements.js';
import { getActiveDocId, updateDocumentInState, getSuggestionById, CURRENT_USER_NAME, getSuggestionsForDoc, getDocumentById } from '../state.js';
import * as supabaseClient from '../supabaseClient.js';
import { debouncedSave } from '../documentManager.js';
import { renderSuggestionThread, hideActiveSuggestionPanel, updateActiveSuggestionThreadTimestamp, setActiveSuggestionPanelIds, updateAllSuggestionIndicators, positionSuggestionStack, getFloatingSuggestionsContainer, clearSuggestionSidebar } from './suggestionUI.js';
import { acceptSuggestion, rejectSuggestion, finalizeCurrentSuggestion } from './suggestionManager.js';
import { restoreSuggestionHighlighting } from './suggestionDOM.js';
import { showTooltip, hideTooltip } from '../textContextMenuController.js';
import { showMenu as showReactionMenu } from '../reactionMenuController.js';
import { showNotification } from '../utils.js';

const SUGGESTION_PANEL_CLASS = 'suggestion-panel';
const SUGGESTION_ADDED_CLASS = 'suggestion-added';
const SUGGESTION_DELETED_CLASS = 'suggestion-deleted';
const COMMENT_SIDEBAR_ID = 'comment-sidebar';

let activeContextMenu = null;
let currentTargetElement = null;

function createContextMenuDOM() {
    const menu = document.createElement('div');
    menu.className = 'comment-action-context-menu';
    menu.id = 'suggestion-action-context-menu';

    const allItems = [
        { action: 'react', label: 'Добавить реакцию', icon: 'Icons/Reaction.svg' },
        { action: 'copy-link', label: 'Копировать ссылку', icon: 'Icons/Link.svg' }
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

function showSuggestionActionContextMenu(targetElement, event) {
    hideSuggestionActionContextMenu();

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
        hideSuggestionActionContextMenu();
        return;
    }

    event.stopPropagation();

    const action = menuItem.dataset.action;
    const suggestionId = currentTargetElement.dataset.suggestionId;
    const suggestionData = getSuggestionById(suggestionId);

    if (!suggestionId || !suggestionData) {
        hideSuggestionActionContextMenu();
        return;
    }

    switch (action) {
        case 'react':
            const reactButton = currentTargetElement.querySelector('.suggestion-action-button[data-action="react"]');
            if (reactButton) {
                 showReactionMenu(reactButton, suggestionId, 'suggestion');
            } else {
                 const moreButton = currentTargetElement.querySelector('.suggestion-action-button[data-action="more"]');
                 if(moreButton) showReactionMenu(moreButton, suggestionId, 'suggestion');
            }
            break;
        case 'copy-link':
            const linkToCopy = `${window.location.href.split('#')[0]}#suggestion-${suggestionId}`;
            navigator.clipboard.writeText(linkToCopy).then(() => {
                showNotification("Ссылка на правку скопирована", "Icons/Link.svg");
            }).catch(err => {
                showNotification("Не удалось скопировать ссылку", "Icons/cancel-circle.svg");
            });
            break;
    }
    hideSuggestionActionContextMenu();
}

function handleClickOutsideContextMenu(event) {
    if (activeContextMenu && !activeContextMenu.contains(event.target) && !event.target.closest('.suggestion-action-button[data-action="more"]')) {
        hideSuggestionActionContextMenu();
    }
}

export function hideSuggestionActionContextMenu() {
    if (activeContextMenu) {
        activeContextMenu.classList.remove('visible');
        activeContextMenu.style.display = 'none';
        activeContextMenu = null;
    }
    currentTargetElement = null;
    document.removeEventListener('mousedown', handleClickOutsideContextMenu, true);
}

export function handleSuggestionHighlightClick(suggestionId) {
    finalizeCurrentSuggestion();
    hideActiveSuggestionPanel();

    const suggestionData = getSuggestionById(suggestionId);
    if (!suggestionData) return;

    const editorContainer = document.querySelector('.editor-container');
    const isSidebarOpen = !editorContainer.classList.contains('comment-sidebar-collapsed');
    const targetContainer = isSidebarOpen ? document.getElementById(COMMENT_SIDEBAR_ID) : getFloatingSuggestionsContainer();

    if (targetContainer) {
        renderSuggestionThread(suggestionData, targetContainer);
        if (isSidebarOpen) {
            const threadWrapper = targetContainer.querySelector(`[data-suggestion-id="${suggestionId}"]`);
            threadWrapper?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
            setActiveSuggestionPanelIds([suggestionId]);
        }
    }
}

export function handleSuggestionActionClick(event) {
    const actionButton = event.target.closest('.suggestion-action-button');
    if (!actionButton) return;

    const suggestionPanel = actionButton.closest(`.${SUGGESTION_PANEL_CLASS}`);
    if (!suggestionPanel) return;

    const action = actionButton.dataset.action;
    const suggestionId = suggestionPanel.dataset.suggestionId;

    if (!suggestionId) return;

    switch (action) {
        case 'reject':
            rejectSuggestion(suggestionId);
            break;
        case 'accept':
            acceptSuggestion(suggestionId);
            break;
        case 'more':
            showSuggestionActionContextMenu(suggestionPanel, event);
            break;
    }
}

export async function handleSendSuggestionReply(parentSuggestionId, replyText) {
    const trimmedReply = replyText.trim();
    if (!trimmedReply) return;
    const currentDocId = getActiveDocId();
    const doc = getDocumentById(currentDocId);
    if (!doc) return;

    const updatedSuggestions = JSON.parse(JSON.stringify(doc.suggestions || []));
    const parentSuggestion = updatedSuggestions.find(s => s.id === parentSuggestionId);
    if (!parentSuggestion) return;

    if (!parentSuggestion.replies) parentSuggestion.replies = [];
    const newReplyId = `${parentSuggestionId}-sr${Date.now()}`;

    const replyData = {
        id: newReplyId,
        parentSuggestionId: parentSuggestionId,
        text: trimmedReply,
        author: CURRENT_USER_NAME,
        timestamp: Date.now(),
    };

    parentSuggestion.replies.push(replyData);
    parentSuggestion.timestamp = Date.now();

    const success = await supabaseClient.updateDocument(currentDocId, { suggestions: updatedSuggestions });

    if (success) {
        updateDocumentInState(currentDocId, { suggestions: updatedSuggestions });
        const parentSuggestionData = getSuggestionById(parentSuggestionId);
        if (parentSuggestionData) {
            const sidebar = document.getElementById(COMMENT_SIDEBAR_ID);
            const floatingContainer = getFloatingSuggestionsContainer();
            const existingSidebarThread = sidebar?.querySelector(`[data-suggestion-id="${parentSuggestionId}"]`);
            const existingFloatingThread = floatingContainer?.querySelector(`[data-suggestion-id="${parentSuggestionId}"]`);

            if (existingSidebarThread) {
                renderSuggestionThread(parentSuggestionData, sidebar);
            }
            if (existingFloatingThread) {
                renderSuggestionThread(parentSuggestionData, floatingContainer);
            }
            updateActiveSuggestionThreadTimestamp(parentSuggestionId);
        }
    }
}

export function triggerReplyToSuggestion(suggestionId) {
    const threadWrapper = document.querySelector(`.suggestion-thread-wrapper[data-suggestion-id="${suggestionId}"]`);
    if (!threadWrapper) return;

    const existingInput = threadWrapper.querySelector('.suggestion-reply-input-panel-wrapper');
    if (existingInput) {
        const textarea = existingInput.querySelector('.suggestion-textarea');
        if (textarea) {
            textarea.focus();
        }
    }
}

function handleIndicatorClick(blockId) {
    finalizeCurrentSuggestion();
    const docId = getActiveDocId();
    if (docId === null) return;

    const suggestionsForDoc = getSuggestionsForDoc(docId);
    const suggestionsOnBlock = suggestionsForDoc.filter(s => s.blockId === blockId && s.status === 'pending').sort((a, b) => a.timestamp - b.timestamp);

    if (suggestionsOnBlock.length === 0) return;

    hideActiveSuggestionPanel();

    const floatingContainer = getFloatingSuggestionsContainer();
    const renderedPanels = [];

    suggestionsOnBlock.forEach(suggestionData => {
        const groupWrapper = renderSuggestionThread(suggestionData, floatingContainer);
        if (groupWrapper) {
            renderedPanels.push(groupWrapper);
        }
    });

    if (renderedPanels.length > 0) {
        positionSuggestionStack(renderedPanels, blockId);
        setActiveSuggestionPanelIds(suggestionsOnBlock.map(s => s.id));
    }
}

export function loadSuggestionsForDocument(docId) {
    clearSuggestionSidebar();

    if (docId === null) {
        return;
    }

    const suggestions = getSuggestionsForDoc(docId);
    if (suggestions.length > 0) {
        suggestions.filter(s => s.status === 'pending').forEach(suggestionData => {
            restoreSuggestionHighlighting(suggestionData);
        });
    }
    updateAllSuggestionIndicators(docId);
}

export function initializeSuggestionController() {
    editorArea?.addEventListener('click', (event) => {
        const highlightSpan = event.target.closest(`.${SUGGESTION_ADDED_CLASS}, .${SUGGESTION_DELETED_CLASS}`);
        if (highlightSpan && highlightSpan.dataset.suggestionId) {
            const suggestionId = highlightSpan.dataset.suggestionId;
            handleSuggestionHighlightClick(suggestionId);
        }
    });
    
    document.addEventListener('indicatorClick', (event) => {
        if (event.detail && event.detail.blockId) {
            handleIndicatorClick(event.detail.blockId);
        }
    });

    document.addEventListener('sendSuggestionReply', (event) => {
        const { parentSuggestionId, replyText } = event.detail;
        if (parentSuggestionId && replyText) {
            handleSendSuggestionReply(parentSuggestionId, replyText);
        }
    });
}