import {
    showCommentEditPanel,
    deleteCommentAndHighlight,
    showReplyEditPanel,
    renderCommentGroup
} from './commentController.js';
import {
    getCommentById,
    getReplyById,
    updateDocumentInState,
    getActiveDocId
} from './state.js';
import * as supabaseClient from './supabaseClient.js';
import { showMenu as showReactionMenu } from './reactionMenuController.js';
import { showNotification } from './utils.js';
import { showTooltip, hideTooltip } from './textContextMenuController.js';

let activeContextMenu = null;
let currentTargetElement = null;

const COMMENT_PANEL_CLASS = 'comment-panel';
const COMMENT_REPLY_CLASS = 'comment-reply';
const COMMENT_GROUP_WRAPPER_CLASS = 'comment-group-wrapper';

function createContextMenuDOM(isReply = false) {
    const menu = document.createElement('div');
    menu.className = 'comment-action-context-menu';
    menu.id = isReply ? 'reply-action-context-menu' : 'comment-action-context-menu';

    const allItems = [
        { action: 'edit', label: isReply ? 'Изменить ответ' : 'Изменить комментарий', icon: 'Icons/Edit.svg' },
        { action: 'copy-link', label: 'Копировать ссылку', icon: 'Icons/Link.svg' },
        { action: 'delete', label: isReply ? 'Удалить ответ' : 'Удалить комментарий', icon: 'Icons/Delete.svg' }
    ];

    const itemsToRender = allItems;

    itemsToRender.forEach(itemData => {
        const menuItem = document.createElement('div');
        menuItem.className = 'comment-context-menu-item';
        menuItem.dataset.action = itemData.action;

        const iconSpan = document.createElement('span');
        iconSpan.className = 'comment-context-menu-icon';
        iconSpan.innerHTML = `<img src="/js/../Icons/${itemData.icon.split('/').pop()}" alt="${itemData.label}">`;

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

function getContextMenu(isReply = false) {
    const menuId = isReply ? 'reply-action-context-menu' : 'comment-action-context-menu';
    let menu = document.getElementById(menuId);
    if (!menu) {
        menu = createContextMenuDOM(isReply);
    }
    return menu;
}

export function showContextMenu(targetElement, event) {
    hideCommentContextMenus();

    const isReply = targetElement.classList.contains(COMMENT_REPLY_CLASS);
    activeContextMenu = getContextMenu(isReply);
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

async function handleContextMenuClick(event) {
    const menuItem = event.target.closest('.comment-context-menu-item');
    if (!menuItem || !currentTargetElement) {
        hideCommentContextMenus();
        return;
    }

    event.stopPropagation();

    const action = menuItem.dataset.action;
    const isReply = currentTargetElement.classList.contains(COMMENT_REPLY_CLASS);
    const replyId = isReply ? currentTargetElement.dataset.replyId : null;
    
    let commentId;
    if (isReply) {
        commentId = currentTargetElement.dataset.parentCommentId;
    } else {
        commentId = currentTargetElement.dataset.commentId;
    }

    if (!commentId) {
        commentId = currentTargetElement.closest(`.${COMMENT_GROUP_WRAPPER_CLASS}`)?.dataset.mainCommentId;
    }

    if (!commentId) {
        hideCommentContextMenus();
        return;
    }

    switch (action) {
        case 'edit':
            if (isReply && replyId) {
                const replyData = getReplyById(commentId, replyId);
                if (replyData) {
                    showReplyEditPanel(replyData, commentId, currentTargetElement);
                }
            } else {
                const commentData = getCommentById(commentId);
                if (commentData) {
                    showCommentEditPanel(commentData);
                }
            }
            break;
        case 'copy-link':
            const linkToCopy = `${window.location.href}#comment-${replyId || commentId}`;
            navigator.clipboard.writeText(linkToCopy).then(() => {
                showNotification("Ссылка скопирована!", "/js/../Icons/Link.svg");
            }).catch(err => {
                showNotification("Не удалось скопировать ссылку", "/js/../Icons/Alert.svg");
            });
            break;
        case 'delete':
            if (isReply && replyId) {
                const docId = getActiveDocId();
                const doc = getDocumentById(docId);
                if (doc) {
                    const updatedComments = JSON.parse(JSON.stringify(doc.comments));
                    const parentComment = updatedComments.find(c => c.id === commentId);
                    if (parentComment) {
                        parentComment.replies = parentComment.replies.filter(r => r.id !== replyId);
                        const success = await supabaseClient.updateDocument(docId, { comments: updatedComments });
                        if (success) {
                            updateDocumentInState(docId, { comments: updatedComments });
                            renderCommentGroup(getCommentById(commentId), true);
                            showNotification("Ответ удален", "Icons/check.svg");
                        }
                    }
                }
            } else {
                await deleteCommentAndHighlight(commentId);
            }
            break;
    }
    hideCommentContextMenus();
}

function handleClickOutsideContextMenu(event) {
    if (activeContextMenu && !activeContextMenu.contains(event.target) && !event.target.closest('.comment-action-button[data-action="more"]')) {
        hideCommentContextMenus();
    }
}

export function hideCommentContextMenus() {
    if (activeContextMenu) {
        activeContextMenu.classList.remove('visible');
        activeContextMenu.style.display = 'none';
        activeContextMenu = null;
    }
    currentTargetElement = null;
    document.removeEventListener('mousedown', handleClickOutsideContextMenu, true);
}

export function initializeCommentActionMenus() {
}

export function handleCommentActionClick(event, parentElement) {
    const actionButton = event.target.closest('.comment-action-button');
    if (!actionButton) return;

    const action = actionButton.dataset.action;
    const isReplyPanel = parentElement.classList.contains(COMMENT_REPLY_CLASS);
    const replyId = isReplyPanel ? parentElement.dataset.replyId : null;

    let commentId;
    if (isReplyPanel) {
        commentId = parentElement.dataset.parentCommentId;
    } else {
        commentId = parentElement.dataset.commentId;
    }

    if (!commentId) {
        commentId = parentElement.closest(`.${COMMENT_GROUP_WRAPPER_CLASS}`)?.dataset.mainCommentId;
    }

    if (!commentId) {
        return;
    }

    switch (action) {
        case 'react':
            const targetIdForReaction = replyId || commentId;
            const targetTypeForReaction = replyId ? 'reply' : 'comment';
            showReactionMenu(actionButton, targetIdForReaction, targetTypeForReaction, replyId ? commentId : null);
            break;
        case 'accept':
            if (!isReplyPanel) {
                deleteCommentAndHighlight(commentId);
            }
            break;
        case 'more':
            showContextMenu(parentElement, event);
            break;
        case 'reply-from-hover':
            const groupWrapper = parentElement.closest(`.${COMMENT_GROUP_WRAPPER_CLASS}`);
            if (groupWrapper) {
                const replyInputPanel = groupWrapper.querySelector('.comment-reply-input-panel');
                if (replyInputPanel) {
                    const textarea = replyInputPanel.querySelector('.comment-textarea');
                    if (textarea) {
                        textarea.focus();
                    }
                }
            }
            break;
    }
}