import { editorArea, mainContent } from '../domElements.js';
import { getActiveDocId, getSuggestionsForDoc, getSuggestionById, CURRENT_USER_NAME, CURRENT_USER_ID, updateDocumentInState, getDocumentById } from '../state.js';
import * as supabaseClient from '../supabaseClient.js';
import { showTooltip, hideTooltip } from '../textContextMenuController.js';
import { NEW_PARAGRAPH_SUGGESTION_MARKER, BLOCK_FORMAT_PLACEHOLDER_TEXT } from '../config.js';
import { handleSuggestionActionClick, handleSendSuggestionReply, triggerReplyToSuggestion } from './suggestionEvents.js';
import { showMenu as showReactionMenu } from '../reactionMenuController.js';

let activeSuggestionPanelIds = [];

const SUGGESTION_THREAD_WRAPPER_CLASS = 'suggestion-thread-wrapper';
const SUGGESTION_PANEL_CLASS = 'suggestion-panel';
const SUGGESTION_REPLY_CLASS = 'suggestion-reply';
const SUGGESTION_REPLY_INPUT_PANEL_WRAPPER_CLASS = 'suggestion-reply-input-panel-wrapper';
const TEXTAREA_FOCUSED_CLASS = 'textarea-focused';
const TEXTAREA_MULTILINE_CLASS = 'textarea-multiline';
const SUGGESTION_DELETED_CLASS = 'suggestion-deleted';
const SUGGESTION_ADDED_CLASS = 'suggestion-added';
const COMMENT_SIDEBAR_ID = 'comment-sidebar';
const FLOATING_SUGGESTIONS_CONTAINER_ID = 'floating-suggestions-container';
const SUGGESTION_INDICATOR_CLASS = 'suggestion-indicator';

export function getFloatingSuggestionsContainer() {
    let container = document.getElementById(FLOATING_SUGGESTIONS_CONTAINER_ID);
    if (!container) {
        container = document.createElement('div');
        container.id = FLOATING_SUGGESTIONS_CONTAINER_ID;
        mainContent.appendChild(container);
    }
    return container;
}

export function hideActiveSuggestionPanel() {
    if (activeSuggestionPanelIds.length > 0) {
        const floatingContainer = getFloatingSuggestionsContainer();
        floatingContainer.innerHTML = '';

        activeSuggestionPanelIds.forEach(suggestionId => {
            const suggestion = getSuggestionById(suggestionId);
            if (suggestion && suggestion.blockId) {
                const block = editorArea.querySelector(`.editor-block[data-block-id="${suggestion.blockId}"]`);
                const indicator = block?.querySelector(`.${SUGGESTION_INDICATOR_CLASS}`);
                if (indicator) indicator.style.visibility = 'visible';
            }
        });
        activeSuggestionPanelIds = [];
    }
}

export function positionSuggestionStack(panels, blockId) {
    if (!panels || panels.length === 0) return;

    const blockElement = editorArea.querySelector(`.editor-block[data-block-id="${blockId}"]`);
    const firstHighlightSpan = blockElement?.querySelector(`.${SUGGESTION_ADDED_CLASS}, .${SUGGESTION_DELETED_CLASS}`);

    if (!firstHighlightSpan) {
        panels.forEach(p => p.style.display = 'none');
        return;
    }

    const mainContentRect = mainContent.getBoundingClientRect();
    const highlightRect = firstHighlightSpan.getBoundingClientRect();
    const margin = 8;
    let lastPanelBottomInViewport = highlightRect.bottom;

    panels.forEach((panel, index) => {
        panel.style.visibility = 'hidden';
        panel.style.display = 'flex';
        const menuRect = panel.getBoundingClientRect();
        panel.style.visibility = 'visible';

        let topInViewport;
        if (index === 0) {
            topInViewport = highlightRect.bottom + margin;
            if (topInViewport + menuRect.height > mainContentRect.bottom - margin) {
                topInViewport = highlightRect.top - menuRect.height - margin;
            }
        } else {
            topInViewport = lastPanelBottomInViewport + margin;
        }

        let leftInViewport = highlightRect.left;

        if (leftInViewport + menuRect.width > mainContentRect.right - margin) {
            leftInViewport = mainContentRect.right - menuRect.width - margin;
        }
        if (leftInViewport < mainContentRect.left + margin) {
            leftInViewport = mainContentRect.left + margin;
        }

        const finalTop = topInViewport - mainContentRect.top + mainContent.scrollTop;
        const finalLeft = leftInViewport - mainContentRect.left + mainContent.scrollLeft;

        panel.style.position = 'absolute';
        panel.style.top = `${finalTop}px`;
        panel.style.left = `${finalLeft}px`;
        panel.style.right = 'auto';

        lastPanelBottomInViewport = topInViewport + menuRect.height;
    });
}

export function positionSuggestionThread(threadWrapper, highlightSpan) {
    if (!threadWrapper || !highlightSpan) {
        if (threadWrapper) threadWrapper.style.display = 'none';
        return;
    }

    const mainContentRect = mainContent.getBoundingClientRect();
    const highlightRect = highlightSpan.getBoundingClientRect();

    threadWrapper.style.visibility = 'hidden';
    threadWrapper.style.display = 'flex';
    const menuRect = threadWrapper.getBoundingClientRect();
    threadWrapper.style.visibility = 'visible';

    const margin = 8;

    let top = highlightRect.bottom + margin;
    let left = highlightRect.left;

    if (top + menuRect.height > mainContentRect.bottom - margin) {
        top = highlightRect.top - menuRect.height - margin;
    }

    if (left + menuRect.width > mainContentRect.right - margin) {
        left = mainContentRect.right - menuRect.width - margin;
    }

    if (left < mainContentRect.left + margin) {
        left = mainContentRect.left + margin;
    }
    if (top < mainContentRect.top + margin) {
        top = mainContentRect.top + margin;
    }

    const finalTop = top - mainContentRect.top + mainContent.scrollTop;
    const finalLeft = left - mainContentRect.left + mainContent.scrollLeft;

    threadWrapper.style.position = 'absolute';
    threadWrapper.style.top = `${finalTop}px`;
    threadWrapper.style.left = `${finalLeft}px`;
    threadWrapper.style.right = 'auto';
    threadWrapper.style.display = 'flex';
}

function formatTimestamp(timestamp) {
    const now = new Date();
    const commentDate = new Date(timestamp);
    const diffSeconds = Math.round((now - commentDate) / 1000);

    if (diffSeconds < 60) return `${diffSeconds} сек`;

    const diffMinutes = Math.round(diffSeconds / 60);
    if (diffMinutes < 60) return `${diffMinutes} мин`;

    const diffHours = Math.round(diffMinutes / 60);
    if (diffHours < 24) return `${diffHours} ч`;

    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const dayBeforeYesterday = new Date(today);
    dayBeforeYesterday.setDate(today.getDate() - 2);

    const commentDay = new Date(commentDate.getFullYear(), commentDate.getMonth(), commentDate.getDate());

    if (commentDay.getTime() === yesterday.getTime()) return 'вчера';
    if (commentDay.getTime() === dayBeforeYesterday.getTime()) return 'позавчера';

    const day = String(commentDate.getDate()).padStart(2, '0');
    const month = String(commentDate.getMonth() + 1).padStart(2, '0');
    const year = String(commentDate.getFullYear()).slice(-2);
    return `${day}.${month}.${year}`;
}

function renderSuggestionReactions(targetId, targetType, reactionsAreaEl, parentSuggestionIdForReply = null) {
    if (!reactionsAreaEl) return;
    reactionsAreaEl.innerHTML = '';
    let targetObject;
    if (targetType === 'suggestion') {
        targetObject = getSuggestionById(targetId);
    } else {
        return;
    }
    const reactions = (targetObject && Array.isArray(targetObject.reactions)) ? targetObject.reactions : [];

    if (reactions.length === 0) {
        reactionsAreaEl.style.display = 'none';
        return;
    }

    reactionsAreaEl.style.display = 'flex';

    reactions.forEach(reaction => {
        if (!reaction.emoji || !Array.isArray(reaction.users) || reaction.users.length === 0) return;
        const reactionButton = document.createElement('button');
        reactionButton.className = 'comment-reaction-emoji';
        reactionButton.dataset.emoji = reaction.emoji;
        if (reaction.users.includes(CURRENT_USER_ID)) reactionButton.classList.add('user-reacted');
        const emojiSpan = document.createElement('span');
        emojiSpan.className = 'emoji'; emojiSpan.textContent = reaction.emoji;
        reactionButton.appendChild(emojiSpan);
        if (reaction.users.length >= 1) {
            const countSpan = document.createElement('span');
            countSpan.className = 'count'; countSpan.textContent = reaction.users.length;
            reactionButton.appendChild(countSpan);
        }
        reactionButton.addEventListener('click', () => handleSuggestionReactionPillClick(targetId, targetType, reaction.emoji));
        reactionsAreaEl.appendChild(reactionButton);
    });

    const addReactionBtn = document.createElement('button');
    addReactionBtn.className = 'comment-add-reaction-button';
    addReactionBtn.innerHTML = `<img src="Icons/Plus.svg" alt="Добавить еще реакцию">`;
    addReactionBtn.addEventListener('mouseover', (e) => showTooltip(e.currentTarget, { text: "Добавить еще реакцию" }));
    addReactionBtn.addEventListener('mouseout', hideTooltip);
    addReactionBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        showReactionMenu(addReactionBtn, targetId, targetType);
    });
    reactionsAreaEl.appendChild(addReactionBtn);
}

async function handleSuggestionReactionPillClick(targetId, targetType, emoji) {
    const docId = getActiveDocId();
    const doc = getDocumentById(docId);
    if (!doc) return;

    const updatedSuggestions = JSON.parse(JSON.stringify(doc.suggestions || []));
    const suggestion = updatedSuggestions.find(s => s.id === targetId);
    if (!suggestion) return;

    if (!Array.isArray(suggestion.reactions)) suggestion.reactions = [];
    const reactionIndex = suggestion.reactions.findIndex(r => r.emoji === emoji);
    let userReacted = false;

    if (reactionIndex > -1) {
        const userIndex = suggestion.reactions[reactionIndex].users.indexOf(CURRENT_USER_ID);
        if (userIndex > -1) {
            suggestion.reactions[reactionIndex].users.splice(userIndex, 1);
            userReacted = true;
            if (suggestion.reactions[reactionIndex].users.length === 0) {
                suggestion.reactions.splice(reactionIndex, 1);
            }
        }
    }

    if (!userReacted) {
        if (reactionIndex > -1) {
            suggestion.reactions[reactionIndex].users.push(CURRENT_USER_ID);
        } else {
            suggestion.reactions.push({ emoji: emoji, users: [CURRENT_USER_ID] });
        }
    }

    const success = await supabaseClient.updateDocument(docId, { suggestions: updatedSuggestions });
    if (success) {
        updateDocumentInState(docId, { suggestions: updatedSuggestions });
        const targetPanel = document.querySelector(`.${SUGGESTION_PANEL_CLASS}[data-suggestion-id="${targetId}"]`);
        if (targetPanel) {
            const reactionsArea = targetPanel.querySelector('.suggestion-reactions-area');
            if (reactionsArea) renderSuggestionReactions(targetId, targetType, reactionsArea);
        }
    }
}

export async function addReactionToSuggestion(targetId, targetType, emoji) {
    const docId = getActiveDocId();
    const doc = getDocumentById(docId);
    if (!doc) return;

    const updatedSuggestions = JSON.parse(JSON.stringify(doc.suggestions || []));
    const suggestion = updatedSuggestions.find(s => s.id === targetId);
    if (!suggestion) return;

    if (!Array.isArray(suggestion.reactions)) suggestion.reactions = [];
    let reactionObj = suggestion.reactions.find(r => r.emoji === emoji);

    if (reactionObj) {
        if (!reactionObj.users.includes(CURRENT_USER_ID)) {
            reactionObj.users.push(CURRENT_USER_ID);
        } else {
            return;
        }
    } else {
        suggestion.reactions.push({ emoji: emoji, users: [CURRENT_USER_ID] });
    }

    const success = await supabaseClient.updateDocument(docId, { suggestions: updatedSuggestions });
    if (success) {
        updateDocumentInState(docId, { suggestions: updatedSuggestions });
        let targetPanel = document.querySelector(`.${SUGGESTION_PANEL_CLASS}[data-suggestion-id="${targetId}"]`);
        if (targetPanel) {
            let reactionsArea = targetPanel.querySelector('.suggestion-reactions-area');
            if (!reactionsArea) {
                reactionsArea = document.createElement('div');
                reactionsArea.className = 'suggestion-reactions-area';
                targetPanel.appendChild(reactionsArea);
            }
            reactionsArea.style.display = 'flex';
            renderSuggestionReactions(targetId, targetType, reactionsArea);
        }
    }
}


function createSuggestionThreadHeader(suggestionData) {
    const headerElement = document.createElement('div');
    headerElement.className = 'suggestion-thread-header';
    const authorTimeGroup = document.createElement('div');
    authorTimeGroup.className = 'suggestion-author-time-group';
    const authorAvatar = document.createElement('img');
    authorAvatar.className = 'suggestion-author-avatar';
    authorAvatar.src = 'Icons/User.svg';
    authorAvatar.alt = suggestionData.author || "Аватар";
    const authorDetailsGroup = document.createElement('div');
    authorDetailsGroup.className = 'suggestion-author-details';
    const authorNameSpan = document.createElement('span');
    authorNameSpan.className = 'suggestion-author-name';
    authorNameSpan.textContent = suggestionData.author || "Аноним";
    const timestampSpan = document.createElement('span');
    timestampSpan.className = 'suggestion-timestamp';
    timestampSpan.textContent = formatTimestamp(suggestionData.timestamp);
    authorDetailsGroup.appendChild(authorNameSpan);
    authorDetailsGroup.appendChild(timestampSpan);
    authorTimeGroup.appendChild(authorAvatar);
    authorTimeGroup.appendChild(authorDetailsGroup);
    headerElement.appendChild(authorTimeGroup);
    const actionsContainer = document.createElement('div');
    actionsContainer.className = 'suggestion-actions-hover-menu';
    const rejectButton = document.createElement('button');
    rejectButton.className = 'suggestion-action-button';
    rejectButton.dataset.action = 'reject';
    rejectButton.innerHTML = '<img src="Icons/cancel.svg" alt="Отклонить">';
    actionsContainer.appendChild(rejectButton);
    rejectButton.addEventListener('mouseover', (e) => showTooltip(e.currentTarget, { text: "Отклонить правку" }));
    rejectButton.addEventListener('mouseout', hideTooltip);
    const acceptButton = document.createElement('button');
    acceptButton.className = 'suggestion-action-button';
    acceptButton.dataset.action = 'accept';
    acceptButton.innerHTML = '<img src="Icons/check.svg" alt="Принять">';
    actionsContainer.appendChild(acceptButton);
    acceptButton.addEventListener('mouseover', (e) => showTooltip(e.currentTarget, { text: "Принять правку" }));
    acceptButton.addEventListener('mouseout', hideTooltip);
    const moreButton = document.createElement('button');
    moreButton.className = 'suggestion-action-button';
    moreButton.dataset.action = 'more';
    moreButton.innerHTML = '<img src="Icons/Menu.svg" alt="Еще">';
    actionsContainer.appendChild(moreButton);
    moreButton.addEventListener('mouseover', (e) => showTooltip(e.currentTarget, { text: "Больше" }));
    moreButton.addEventListener('mouseout', hideTooltip);
    headerElement.appendChild(actionsContainer);
    return headerElement;
}

function createSuggestionThreadChanges(suggestionData) {
    const changesElement = document.createElement('div');
    changesElement.className = 'suggestion-changes-content';
    const metadata = suggestionData.metadata || {};
    const isFormatChange = metadata.type === 'format' && (metadata.action || metadata.formatName);
    const isListContinuation = metadata.isListContinuation && Array.isArray(suggestionData.suggestedAdditions);

    const createChangeGroup = (label, text, className) => {
        const group = document.createElement('div');
        group.className = 'suggestion-change-group';
        const labelSpan = document.createElement('span');
        labelSpan.className = 'suggestion-change-label';
        labelSpan.textContent = label;
        const textSpan = document.createElement('span');
        textSpan.className = `suggestion-change-text ${className}`;
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = text;
        textSpan.textContent = `"${tempDiv.textContent || ' '}"`;
        group.appendChild(labelSpan);
        group.appendChild(textSpan);
        return group;
    };

    if (isListContinuation) {
        if (suggestionData.suggestedText && suggestionData.suggestedText !== "") {
            changesElement.appendChild(createChangeGroup('Добавить:', suggestionData.suggestedText, 'suggestion-added-text'));
        }
        suggestionData.suggestedAdditions.filter(itemHtml => itemHtml && itemHtml.trim() !== '').forEach(itemHtml => {
            changesElement.appendChild(createChangeGroup('Добавить:', itemHtml, 'suggestion-added-text'));
        });
    } else if (isFormatChange && metadata.action && metadata.formatName) {
        const actionGroup = document.createElement('div');
        actionGroup.className = 'suggestion-change-group suggestion-format-action-group';
        const actionLabel = document.createElement('span');
        actionLabel.className = 'suggestion-change-label';
        const prefix = metadata.action.startsWith('remove') ? 'Удалить' : 'Добавить';
        actionLabel.textContent = `${prefix}: ${metadata.formatName}`;
        actionGroup.appendChild(actionLabel);
        changesElement.appendChild(actionGroup);
    } else if (metadata.isMarkdownTrigger) {
        changesElement.appendChild(createChangeGroup('Добавить:', 'Новый блок', 'suggestion-added-text'));
    } else {
        if (suggestionData.originalText && suggestionData.originalText !== "") {
            changesElement.appendChild(createChangeGroup('Удалить:', suggestionData.originalText, 'suggestion-deleted-text'));
        }
        if (suggestionData.suggestedText && suggestionData.suggestedText !== "") {
            const addText = suggestionData.suggestedText === NEW_PARAGRAPH_SUGGESTION_MARKER ? 'Абзац' : suggestionData.suggestedText;
            changesElement.appendChild(createChangeGroup('Добавить:', addText, 'suggestion-added-text'));
        }
    }
    const reactionsArea = document.createElement('div');
    reactionsArea.className = 'suggestion-reactions-area';
    changesElement.appendChild(reactionsArea);
    return changesElement;
}

function createSuggestionReplyPanelDOM(replyData, parentSuggestionId) {
    const replyElement = document.createElement('div');
    replyElement.className = SUGGESTION_REPLY_CLASS;
    replyElement.dataset.replyId = replyData.id;
    replyElement.dataset.parentSuggestionId = parentSuggestionId;
    const avatarContainer = document.createElement('div');
    avatarContainer.className = 'suggestion-reply-avatar-container';
    const avatarImg = document.createElement('img');
    avatarImg.className = 'suggestion-reply-avatar';
    avatarImg.src = 'Icons/User.svg';
    avatarImg.alt = replyData.author || "Аватар";
    avatarContainer.appendChild(avatarImg);
    const contentContainer = document.createElement('div');
    contentContainer.className = 'suggestion-reply-content-container';
    const headerElement = document.createElement('div');
    headerElement.className = 'suggestion-reply-header';
    const authorNameSpan = document.createElement('span');
    authorNameSpan.className = 'suggestion-reply-author';
    authorNameSpan.textContent = replyData.author || "Аноним";
    const timestampSpan = document.createElement('span');
    timestampSpan.className = 'suggestion-reply-timestamp';
    timestampSpan.textContent = formatTimestamp(replyData.timestamp);
    headerElement.appendChild(authorNameSpan);
    headerElement.appendChild(timestampSpan);
    const textElement = document.createElement('div');
    textElement.className = 'suggestion-reply-text';
    textElement.innerHTML = (replyData.text || "").replace(/\n/g, '<br>');
    contentContainer.appendChild(headerElement);
    contentContainer.appendChild(textElement);
    replyElement.appendChild(avatarContainer);
    replyElement.appendChild(contentContainer);
    return replyElement;
}

function createSuggestionReplyInputPanelDOM(parentSuggestionId) {
    const wrapperElement = document.createElement('div');
    wrapperElement.className = SUGGESTION_REPLY_INPUT_PANEL_WRAPPER_CLASS;
    wrapperElement.dataset.parentSuggestionId = parentSuggestionId;
    const avatarContainer = document.createElement('div');
    avatarContainer.className = 'suggestion-reply-avatar-container';
    const avatarImg = document.createElement('img');
    avatarImg.className = 'suggestion-reply-avatar';
    avatarImg.src = 'Icons/User.svg';
    avatarImg.alt = CURRENT_USER_NAME;
    avatarContainer.appendChild(avatarImg);
    const contentContainer = document.createElement('div');
    contentContainer.className = 'suggestion-reply-input-content-container';
    const textareaWrapper = document.createElement('div');
    textareaWrapper.className = 'suggestion-textarea-wrapper';
    const textarea = document.createElement('textarea');
    textarea.className = 'suggestion-textarea';
    textarea.placeholder = 'Ответить...';
    textarea.rows = 1;
    textareaWrapper.appendChild(textarea);
    contentContainer.appendChild(textareaWrapper);
    wrapperElement.appendChild(avatarContainer);
    wrapperElement.appendChild(contentContainer);
    textarea.addEventListener('focus', () => textareaWrapper.classList.add(TEXTAREA_FOCUSED_CLASS));
    textarea.addEventListener('blur', () => textareaWrapper.classList.remove(TEXTAREA_FOCUSED_CLASS));
    textarea.addEventListener('input', () => {
        textarea.style.height = 'auto';
        const maxHeight = parseFloat(getComputedStyle(textarea).maxHeight);
        textarea.style.height = `${Math.min(textarea.scrollHeight, maxHeight)}px`;
        const initialHeight = parseFloat(getComputedStyle(textarea).minHeight);
        if (textarea.scrollHeight > initialHeight + 5) {
            textareaWrapper.classList.add(TEXTAREA_MULTILINE_CLASS);
        } else {
            textareaWrapper.classList.remove(TEXTAREA_MULTILINE_CLASS);
        }
    });
    textarea.addEventListener('keydown', (event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
            event.preventDefault();
            event.stopPropagation();
            textarea.select();
            return;
        }
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            if (textarea.value.trim() !== '') {
                const event = new CustomEvent('sendSuggestionReply', { detail: { parentSuggestionId, replyText: textarea.value } });
                document.dispatchEvent(event);
                textarea.value = '';
                textarea.style.height = 'auto';
                textarea.style.height = `${parseFloat(getComputedStyle(textarea).minHeight)}px`;
                textareaWrapper.classList.remove(TEXTAREA_MULTILINE_CLASS);
            }
        } else if (event.key === 'Escape') {
            event.preventDefault();
            if (wrapperElement && document.body.contains(wrapperElement)) {
                wrapperElement.remove();
            }
        }
    });
    return { wrapperElement, textarea, textareaWrapper };
}

export function updateSuggestionThreadContent(suggestionData) {
    const threadWrapper = document.querySelector(`.${SUGGESTION_THREAD_WRAPPER_CLASS}[data-suggestion-id="${suggestionData.id}"]`);
    if (!threadWrapper) return;

    const oldChangesElement = threadWrapper.querySelector('.suggestion-changes-content');
    const newChangesElement = createSuggestionThreadChanges(suggestionData);

    if (oldChangesElement) {
        oldChangesElement.replaceWith(newChangesElement);
    }

    const timestampSpan = threadWrapper.querySelector('.suggestion-timestamp');
    if (timestampSpan) {
        timestampSpan.textContent = formatTimestamp(suggestionData.timestamp);
    }

    const reactionsArea = newChangesElement.querySelector('.suggestion-reactions-area');
    if (reactionsArea) {
        renderSuggestionReactions(suggestionData.id, 'suggestion', reactionsArea);
    }
}

export function renderSuggestionThread(suggestionData, targetContainer = null) {
    const container = targetContainer || document.getElementById(COMMENT_SIDEBAR_ID);
    if (!container) return null;

    let threadWrapper = container.querySelector(`.${SUGGESTION_THREAD_WRAPPER_CLASS}[data-suggestion-id="${suggestionData.id}"]`);
    const isUpdate = !!threadWrapper;

    if (!isUpdate) {
        threadWrapper = document.createElement('div');
        threadWrapper.className = SUGGESTION_THREAD_WRAPPER_CLASS;
        threadWrapper.dataset.suggestionId = suggestionData.id;
    }
    
    threadWrapper.innerHTML = '';

    const suggestionPanel = document.createElement('div');
    suggestionPanel.className = SUGGESTION_PANEL_CLASS;
    suggestionPanel.dataset.suggestionId = suggestionData.id;

    const headerElement = createSuggestionThreadHeader(suggestionData);
    const changesElement = createSuggestionThreadChanges(suggestionData);

    suggestionPanel.appendChild(headerElement);
    suggestionPanel.appendChild(changesElement);
    threadWrapper.appendChild(suggestionPanel);

    if (suggestionData.replies && suggestionData.replies.length > 0) {
        const repliesContainer = document.createElement('div');
        repliesContainer.className = 'suggestion-replies-container';
        suggestionData.replies.sort((a, b) => a.timestamp - b.timestamp).forEach(reply => {
            repliesContainer.appendChild(createSuggestionReplyPanelDOM(reply, suggestionData.id));
        });
        threadWrapper.appendChild(repliesContainer);
    }

    const { wrapperElement: replyInputPanel } = createSuggestionReplyInputPanelDOM(suggestionData.id);
    threadWrapper.appendChild(replyInputPanel);

    if (!isUpdate) {
        container.appendChild(threadWrapper);
    }
    
    const reactionsArea = threadWrapper.querySelector('.suggestion-reactions-area');
    if (reactionsArea) {
        renderSuggestionReactions(suggestionData.id, 'suggestion', reactionsArea);
    }

    if (container.id === FLOATING_SUGGESTIONS_CONTAINER_ID) {
        const highlightSpan = editorArea.querySelector(`.${SUGGESTION_ADDED_CLASS}[data-suggestion-id="${suggestionData.id}"], .${SUGGESTION_DELETED_CLASS}[data-suggestion-id="${suggestionData.id}"]`);
        if(highlightSpan) {
            positionSuggestionThread(threadWrapper, highlightSpan);
        }
    } else {
        threadWrapper.style.position = 'relative';
        threadWrapper.style.top = 'auto';
        threadWrapper.style.left = 'auto';
    }
    return threadWrapper;
}


export function updateSuggestionIndicator(blockId) {
    if (!blockId) return;
    const blockElement = editorArea?.querySelector(`.editor-block[data-block-id="${blockId}"]`);
    if (!blockElement) return;

    const docId = getActiveDocId();
    const suggestionsForDoc = getSuggestionsForDoc(docId);
    const suggestionsOnBlock = suggestionsForDoc.filter(s => s.blockId === blockId && (s.status === 'pending' || s.status === 'composing'));

    let totalCount = 0;
    suggestionsOnBlock.forEach(suggestion => {
        totalCount += 1;
        totalCount += (suggestion.replies || []).length;
    });

    let indicator = blockElement.querySelector(`.${SUGGESTION_INDICATOR_CLASS}`);

    if (totalCount > 0) {
        if (!indicator) {
            indicator = document.createElement('div');
            indicator.className = SUGGESTION_INDICATOR_CLASS;
            indicator.innerHTML = `<img src="Icons/suggest.svg" alt="Suggestions"><span class="count"></span>`;
            blockElement.appendChild(indicator);
            indicator.addEventListener('click', (e) => {
                e.stopPropagation();
                const event = new CustomEvent('indicatorClick', { detail: { blockId } });
                document.dispatchEvent(event);
            });
        }
        const countSpan = indicator.querySelector('.count');
        if (countSpan) countSpan.textContent = totalCount;
    } else {
        if (indicator) indicator.remove();
    }
}

export function updateAllSuggestionIndicators(docId) {
    if (!editorArea) return;
    editorArea.querySelectorAll(`.${SUGGESTION_INDICATOR_CLASS}`).forEach(ind => ind.remove());
    if (docId === null) return;

    const suggestions = getSuggestionsForDoc(docId);
    const blockIdsWithSuggestions = [...new Set(suggestions.filter(s => s.status === 'pending' || s.status === 'composing').map(s => s.blockId))];
    blockIdsWithSuggestions.forEach(blockId => {
        if (blockId) updateSuggestionIndicator(blockId);
    });
}

export function updateActiveSuggestionThreadTimestamp(suggestionId) {
    const suggestionThreadsWrapper = document.getElementById(COMMENT_SIDEBAR_ID);
    const suggestionPanel = suggestionThreadsWrapper?.querySelector(`.${SUGGESTION_PANEL_CLASS}[data-suggestion-id="${suggestionId}"]`);
    if (suggestionPanel) {
        const timestampSpan = suggestionPanel.querySelector('.suggestion-timestamp');
        const suggestionData = getSuggestionById(suggestionId);
        if (timestampSpan && suggestionData) {
            timestampSpan.textContent = formatTimestamp(suggestionData.timestamp);
        }
    }
}

export function deleteSuggestionThread(suggestionId) {
    const sidebar = document.getElementById(COMMENT_SIDEBAR_ID);
    const threadInSidebar = sidebar?.querySelector(`.${SUGGESTION_THREAD_WRAPPER_CLASS}[data-suggestion-id="${suggestionId}"]`);
    if (threadInSidebar) threadInSidebar.remove();
    
    const floatingContainer = getFloatingSuggestionsContainer();
    const threadInFloating = floatingContainer?.querySelector(`.${SUGGESTION_THREAD_WRAPPER_CLASS}[data-suggestion-id="${suggestionId}"]`);
    if (threadInFloating) threadInFloating.remove();
}

export function renderAllSuggestionsForDocument(docId) {
    const container = document.getElementById(COMMENT_SIDEBAR_ID);
    if (!container) return;
    clearSuggestionSidebar();
    const suggestions = getSuggestionsForDoc(docId);
    const pendingSuggestions = suggestions.filter(s => s.status === 'pending');
    pendingSuggestions.forEach(suggestion => renderSuggestionThread(suggestion, container));
}

export function clearSuggestionSidebar() {
    const sidebar = document.getElementById(COMMENT_SIDEBAR_ID);
    sidebar?.querySelectorAll(`.${SUGGESTION_THREAD_WRAPPER_CLASS}`).forEach(el => el.remove());
}

export function setActiveSuggestionPanelIds(ids) {
    activeSuggestionPanelIds = ids;
}