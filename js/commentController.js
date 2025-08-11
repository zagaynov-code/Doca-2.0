import { editorArea, mainContent } from './domElements.js';
import {
    getActiveDocId,
    getCommentsForDoc,
    getCommentById,
    getReplyById,
    updateDocumentInState,
    getDocumentById
} from './state.js';
import * as supabaseClient from './supabaseClient.js';
import * as auth from './auth.js';
import { debouncedSave } from './documentManager.js';
import { getEditableContentElement, getToggleTitleElement } from './blockUtils.js';
import { showMenu as showReactionMenu } from './reactionMenuController.js';
import { showNotification } from './utils.js';
import { handleCommentActionClick } from './commentActionMenuController.js';
import { showTooltip, hideTooltip } from './textContextMenuController.js';

let activeCommentEditingTextareaWrapper = null;
let activeReplyEditingTextareaWrapper = null;
let recentlySavedEdit = false;
let activeCommentPanelIds = [];

const COMMENT_HIGHLIGHT_CLASS = 'comment-highlight';
const HIGHLIGHT_SPAN_TAG = 'SPAN';
const COMMENT_GROUP_WRAPPER_CLASS = 'comment-group-wrapper';
const COMMENT_PANEL_CLASS = 'comment-panel';
const COMMENT_REPLY_CLASS = 'comment-reply';
const COMMENT_INPUT_PANEL_WRAPPER_CLASS = 'comment-input-panel-wrapper';
const TEXTAREA_FOCUSED_CLASS = 'textarea-focused';
const HAS_THREAD_LINE_TO_NEXT_CLASS = 'has-thread-line-to-next';
const TEXTAREA_MULTILINE_CLASS = 'textarea-multiline';
const COMMENT_EDIT_PANEL_CLASS = 'comment-edit-panel';
const COMMENT_INDICATOR_CLASS = 'comment-indicator';
const FLOATING_COMMENTS_CONTAINER_ID = 'floating-comments-container';

const COMMENT_HEADER_WRAPPER_CLASS = 'comment-header-wrapper';
const COMMENT_BODY_WRAPPER_CLASS = 'comment-body-wrapper';
const COMMENT_SIDEBAR_ID = 'comment-sidebar';

const COMMENT_REPLIES_CONTAINER_CLASS = 'comment-replies-container';
const TOGGLE_REPLIES_BUTTON_CLASS = 'toggle-replies-button';
const REPLIES_HIDDEN_CLASS = 'replies-hidden';


function getCommentSidebar() {
    return document.getElementById(COMMENT_SIDEBAR_ID);
}

function getFloatingCommentsContainer() {
    let container = document.getElementById(FLOATING_COMMENTS_CONTAINER_ID);
    if (!container) {
        container = document.createElement('div');
        container.id = FLOATING_COMMENTS_CONTAINER_ID;
        mainContent.appendChild(container);
    }
    return container;
}

function setCommentSidebarVisibility(visible) {
    const sidebar = getCommentSidebar();
    const editorContainer = document.querySelector('.editor-container');
    if (sidebar && editorContainer) {
        editorContainer.classList.toggle('comment-sidebar-collapsed', !visible);
    }
}

function checkAndToggleSidebar() {
    const sidebar = getCommentSidebar();
    if (sidebar) {
        const hasVisibleComments = sidebar.querySelector(`.${COMMENT_GROUP_WRAPPER_CLASS}, .${COMMENT_INPUT_PANEL_WRAPPER_CLASS}[data-is-main-input="true"]`);
        setCommentSidebarVisibility(!!hasVisibleComments);
    }
}

export function hideActiveCommentPanel() {
    if (activeCommentPanelIds.length > 0) {
        const floatingContainer = getFloatingCommentsContainer();
        floatingContainer.innerHTML = '';

        activeCommentPanelIds.forEach(commentId => {
            const comment = getCommentById(commentId);
            if (comment && comment.blockId) {
                const block = editorArea.querySelector(`.editor-block[data-block-id="${comment.blockId}"]`);
                const indicator = block?.querySelector(`.${COMMENT_INDICATOR_CLASS}`);
                if (indicator) indicator.style.visibility = 'visible';
            }
        });
        activeCommentPanelIds = [];
    }
}

function positionCommentStack(panels, blockId) {
    if (!panels || panels.length === 0) return;

    const blockElement = editorArea.querySelector(`.editor-block[data-block-id="${blockId}"]`);
    const firstHighlightSpan = blockElement?.querySelector(`.${COMMENT_HIGHLIGHT_CLASS}`);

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

function repositionActiveStack() {
    if (activeCommentPanelIds.length > 0) {
        const floatingContainer = getFloatingCommentsContainer();
        const panels = Array.from(floatingContainer.querySelectorAll(`.${COMMENT_GROUP_WRAPPER_CLASS}`));
        if (panels.length > 0) {
            const firstCommentId = panels[0].dataset.mainCommentId;
            const commentData = getCommentById(firstCommentId);
            if (commentData && commentData.blockId) {
                positionCommentStack(panels, commentData.blockId);
            }
        }
    }
}


function positionCommentThread(threadWrapper, highlightSpan) {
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

    if (diffSeconds < 60) {
        return `${diffSeconds} сек`;
    }

    const diffMinutes = Math.round(diffSeconds / 60);
    if (diffMinutes < 60) {
        return `${diffMinutes} мин`;
    }

    const diffHours = Math.round(diffMinutes / 60);
    if (diffHours < 24) {
        return `${diffHours} ч`;
    }

    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const dayBeforeYesterday = new Date(today);
    dayBeforeYesterday.setDate(today.getDate() - 2);

    const commentDay = new Date(commentDate.getFullYear(), commentDate.getMonth(), commentDate.getDate());

    if (commentDay.getTime() === yesterday.getTime()) {
        return 'вчера';
    }

    if (commentDay.getTime() === dayBeforeYesterday.getTime()) {
        return 'позавчера';
    }

    const day = String(commentDate.getDate()).padStart(2, '0');
    const month = String(commentDate.getMonth() + 1).padStart(2, '0');
    const year = String(commentDate.getFullYear()).slice(-2);
    return `${day}.${month}.${year}`;
}

function unwrapElement(element) {
    const parent = element.parentNode;
    if (!parent) return;
    while (element.firstChild) {
        parent.insertBefore(element.firstChild, element);
    }
    parent.removeChild(element);
    parent.normalize();
}

function removeHighlight(commentId) {
    if (editorArea) {
        editorArea.querySelectorAll(`.${COMMENT_HIGHLIGHT_CLASS}[data-comment-id="${commentId}"]`).forEach(unwrapElement);
        editorArea.normalize();
    }
}

function processRangeTextNodes(range, wrapFunction) {
    if (!range || range.collapsed) return;
    const commonAncestor = range.commonAncestorContainer;
    const walker = document.createTreeWalker(commonAncestor, NodeFilter.SHOW_TEXT, {
        acceptNode: (node) => range.intersectsNode(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
    });
    const nodesToProcess = [];
    let tempNode;
    while (tempNode = walker.nextNode()) nodesToProcess.push(tempNode);
    if (nodesToProcess.length === 0) {
        if (range.startContainer === range.endContainer && range.startContainer.nodeType === Node.TEXT_NODE) {
            nodesToProcess.push(range.startContainer);
        } else { return; }
    }
    nodesToProcess.forEach(textNode => {
        if (!textNode.parentNode || !document.body.contains(textNode)) return;
        const nodeRange = document.createRange();
        nodeRange.selectNodeContents(textNode);
        const isStartNode = (textNode === range.startContainer);
        const isEndNode = (textNode === range.endContainer);
        const start = isStartNode ? range.startOffset : 0;
        const end = isEndNode ? range.endOffset : textNode.length;
        if (start >= end) return;
        try {
            let nodeToWrap = textNode;
            if (end < textNode.length) {
                nodeToWrap = textNode.splitText(end);
                if (start > 0) { textNode.splitText(start); nodeToWrap = textNode.nextSibling; }
                else { nodeToWrap = textNode; }
            } else if (start > 0) { nodeToWrap = textNode.splitText(start); }
            if (nodeToWrap && nodeToWrap.length > 0 && nodeToWrap.parentNode) {
                 const wrapper = wrapFunction(nodeToWrap);
                 if (wrapper) { nodeToWrap.parentNode.insertBefore(wrapper, nodeToWrap); wrapper.appendChild(nodeToWrap); }
            }
        } catch (e) { textNode.parentNode?.normalize(); }
    });
    try { commonAncestor.normalize(); } catch(e) {}
}

function getEditableParts(blockElement) {
    if (!blockElement) return [];
    const parts = [];
    const mainContentEl = getEditableContentElement(blockElement);
    if (mainContentEl) parts.push(mainContentEl);
    const toggleTitle = getToggleTitleElement(blockElement);
    if (toggleTitle) parts.push(toggleTitle);
    return parts;
}

function removeHighlightInRange(range) {
    if (!range) return;
    const commonAncestor = range.commonAncestorContainer;
    if (!commonAncestor) return;
    const spansToRemove = [];
    const walker = document.createTreeWalker( commonAncestor, NodeFilter.SHOW_ELEMENT,
        { acceptNode: (node) => (node.tagName === HIGHLIGHT_SPAN_TAG && node.classList.contains(COMMENT_HIGHLIGHT_CLASS) && range.intersectsNode(node)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP }
    );
    let currentNode;
    while (currentNode = walker.nextNode()) spansToRemove.push(currentNode);
    spansToRemove.forEach(span => unwrapElement(span));
    if (spansToRemove.length > 0) try { commonAncestor.normalize(); } catch (e) {}
}

function applyHighlight(range, commentId) {
    if (!range || range.collapsed) return { success: false };
    const highlightedText = range.toString();
    const startContainer = range.startContainer;
    const startBlockElement = startContainer.nodeType === Node.ELEMENT_NODE ? startContainer.closest('.editor-block') : startContainer.parentElement?.closest('.editor-block');
    if (!startBlockElement || !startBlockElement.dataset.blockId) return { success: false };
    const blockId = startBlockElement.dataset.blockId;
    const editableParts = getEditableParts(startBlockElement);
    if (editableParts.length === 0) return { success: false };
    let foundStartOffset = -1, foundEndOffset = -1;
    function findOffset(targetNode, targetOffsetInNode) {
        let cumulativeOffset = 0;
        for (const part of editableParts) {
            const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
            let node;
            while(node = walker.nextNode()) {
                if (node === targetNode) return cumulativeOffset + targetOffsetInNode;
                cumulativeOffset += node.length;
            }
        }
        return -1;
    }
    foundStartOffset = findOffset(range.startContainer, range.startOffset);
    foundEndOffset = findOffset(range.endContainer, range.endOffset);
    try {
        removeHighlightInRange(range.cloneRange());
        processRangeTextNodes(range.cloneRange(), () => {
            const wrapper = document.createElement(HIGHLIGHT_SPAN_TAG);
            wrapper.className = COMMENT_HIGHLIGHT_CLASS;
            wrapper.dataset.commentId = commentId;
            return wrapper;
        });
        return { success: true, blockId, startOffset: foundStartOffset !== -1 ? foundStartOffset : undefined, endOffset: foundEndOffset !== -1 ? foundEndOffset : undefined, text: highlightedText };
    } catch (error) { return { success: false }; }
}

function restoreHighlight(commentData) {
    const { id, blockId, startOffset, endOffset, highlightedText } = commentData;
    if (editorArea) {
        const existingSpan = editorArea.querySelector(`.${COMMENT_HIGHLIGHT_CLASS}[data-comment-id="${id}"]`);
        if (existingSpan) return;
    }
    if (!blockId || highlightedText === undefined) return;
    const blockElement = editorArea?.querySelector(`.editor-block[data-block-id="${blockId}"]`);
    if (!blockElement) return;
    const editableParts = getEditableParts(blockElement);
    if (editableParts.length === 0) return;
    let reconstructedRange = null;
    if (startOffset !== undefined && endOffset !== undefined && startOffset < endOffset) {
        let currentCumulativeOffset = 0;
        let rangeStartNode = null, rangeStartOffsetInNode = 0, rangeEndNode = null, rangeEndOffsetInNode = 0;
        for (const part of editableParts) {
            const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
            let node;
            while (node = walker.nextNode()) {
                const nodeLength = node.length;
                if (!rangeStartNode && startOffset >= currentCumulativeOffset && startOffset <= currentCumulativeOffset + nodeLength) { rangeStartNode = node; rangeStartOffsetInNode = startOffset - currentCumulativeOffset; }
                if (!rangeEndNode && endOffset > currentCumulativeOffset && endOffset <= currentCumulativeOffset + nodeLength) { rangeEndNode = node; rangeEndOffsetInNode = endOffset - currentCumulativeOffset; }
                currentCumulativeOffset += nodeLength;
                if (rangeStartNode && rangeEndNode) break;
            }
            if (rangeStartNode && rangeEndNode) break;
        }
        if (rangeStartNode && rangeEndNode) try { reconstructedRange = document.createRange(); reconstructedRange.setStart(rangeStartNode, rangeStartOffsetInNode); reconstructedRange.setEnd(rangeEndNode, rangeEndOffsetInNode); if (reconstructedRange.toString() !== highlightedText) reconstructedRange = null; } catch (e) { reconstructedRange = null; }
    }
    if (!reconstructedRange && highlightedText) {
        for (const part of editableParts) {
            const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
            let node;
            while (node = walker.nextNode()) {
                let indexInNode = -1, searchStartIndex = 0;
                while ((indexInNode = node.textContent.indexOf(highlightedText, searchStartIndex)) !== -1) {
                    const potentialRange = document.createRange(); potentialRange.setStart(node, indexInNode); potentialRange.setEnd(node, indexInNode + highlightedText.length);
                    let alreadyHighlighted = false;
                    const tempWalker = document.createTreeWalker(potentialRange.commonAncestorContainer, NodeFilter.SHOW_ELEMENT, { acceptNode: (n) => (n.tagName === HIGHLIGHT_SPAN_TAG && n.classList.contains(COMMENT_HIGHLIGHT_CLASS) && potentialRange.intersectsNode(n)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP });
                    if (tempWalker.nextNode()) alreadyHighlighted = true;
                    if (!alreadyHighlighted) { reconstructedRange = potentialRange; break; }
                    searchStartIndex = indexInNode + 1;
                }
                if (reconstructedRange) break;
            }
            if (reconstructedRange) break;
        }
    }
    if (reconstructedRange && !reconstructedRange.collapsed) try { processRangeTextNodes(reconstructedRange, () => { const wrapper = document.createElement(HIGHLIGHT_SPAN_TAG); wrapper.className = COMMENT_HIGHLIGHT_CLASS; wrapper.dataset.commentId = id; return wrapper; }); } catch (error) {}
}

function handleIndicatorClick(blockId) {
    const docId = getActiveDocId();
    if (docId === null) return;

    const commentsForDoc = getCommentsForDoc(docId);
    const commentsOnBlock = commentsForDoc.filter(c => c.blockId === blockId).sort((a, b) => a.timestamp - b.timestamp);

    if (commentsOnBlock.length === 0) return;

    hideActiveCommentPanel();

    const floatingContainer = getFloatingCommentsContainer();
    const renderedPanels = [];

    commentsOnBlock.forEach(commentData => {
        const groupWrapper = renderCommentGroup(commentData, false, floatingContainer);
        if (groupWrapper) {
            renderedPanels.push(groupWrapper);
        }
    });

    if (renderedPanels.length > 0) {
        positionCommentStack(renderedPanels, blockId);
        activeCommentPanelIds = commentsOnBlock.map(c => c.id);
    }
}

function updateCommentIndicator(blockId) {
    if (!blockId) return;
    const blockElement = editorArea?.querySelector(`.editor-block[data-block-id="${blockId}"]`);
    if (!blockElement) return;

    const docId = getActiveDocId();
    const commentsForDoc = getCommentsForDoc(docId);
    const commentsOnBlock = commentsForDoc.filter(c => c.blockId === blockId);

    let totalCount = 0;
    commentsOnBlock.forEach(comment => {
        totalCount += 1;
        totalCount += (comment.replies || []).length;
    });

    let indicator = blockElement.querySelector(`.${COMMENT_INDICATOR_CLASS}`);

    if (totalCount > 0) {
        if (!indicator) {
            indicator = document.createElement('div');
            indicator.className = COMMENT_INDICATOR_CLASS;
            indicator.innerHTML = `<img src="Icons/Comment.svg" alt="Comments"><span class="count"></span>`;
            blockElement.appendChild(indicator);
            indicator.addEventListener('click', (e) => {
                e.stopPropagation();
                handleIndicatorClick(blockId);
            });
        }
        const countSpan = indicator.querySelector('.count');
        if (countSpan) {
            countSpan.textContent = totalCount;
        }
    } else {
        if (indicator) {
            indicator.remove();
        }
    }
}

function updateAllCommentIndicators(docId) {
    if (!editorArea) return;
    editorArea.querySelectorAll(`.${COMMENT_INDICATOR_CLASS}`).forEach(ind => ind.remove());
    if (docId === null) return;

    const comments = getCommentsForDoc(docId);
    const blockIdsWithComments = [...new Set(comments.map(c => c.blockId))];
    blockIdsWithComments.forEach(blockId => {
        if (blockId) {
            updateCommentIndicator(blockId);
        }
    });
}

export async function deleteCommentAndHighlight(commentId) {
    if (!commentId) return;
    
    const docId = getActiveDocId();
    const doc = getDocumentById(docId);
    if (!doc) return;

    const comment = getCommentById(commentId);
    const blockId = comment?.blockId;
    
    const updatedComments = doc.comments.filter(c => c.id !== commentId);

    const success = await supabaseClient.updateDocument(docId, { comments: updatedComments });

    if (success) {
        updateDocumentInState(docId, { comments: updatedComments });
        removeHighlight(commentId);
        
        const sidebarContainer = getCommentSidebar();
        const floatingContainer = getFloatingCommentsContainer();

        const groupWrapperSidebar = sidebarContainer?.querySelector(`.${COMMENT_GROUP_WRAPPER_CLASS}[data-main-comment-id="${commentId}"]`);
        if (groupWrapperSidebar) groupWrapperSidebar.remove();
        
        const groupWrapperFloating = floatingContainer?.querySelector(`.${COMMENT_GROUP_WRAPPER_CLASS}[data-main-comment-id="${commentId}"]`);
        if (groupWrapperFloating) groupWrapperFloating.remove();

        showNotification("Вы приняли комментарий", "Icons/check.svg");
        checkAndToggleSidebar();
        if (blockId) {
            updateCommentIndicator(blockId);
        }
    }
}

function renderCommentOrReplyReactions(targetId, targetType, reactionsAreaEl, parentCommentIdForReply = null) {
    if (!reactionsAreaEl) return;
    reactionsAreaEl.innerHTML = '';
    let targetObject;
    if (targetType === 'comment') {
        targetObject = getCommentById(targetId);
    } else if (targetType === 'reply' && parentCommentIdForReply) {
        targetObject = getReplyById(parentCommentIdForReply, targetId);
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
        if (reaction.users.includes(auth.getCurrentUser()?.id)) reactionButton.classList.add('user-reacted');
        const emojiSpan = document.createElement('span');
        emojiSpan.className = 'emoji'; emojiSpan.textContent = reaction.emoji;
        reactionButton.appendChild(emojiSpan);
        if (reaction.users.length >= 1) {
            const countSpan = document.createElement('span');
            countSpan.className = 'count'; countSpan.textContent = reaction.users.length;
            reactionButton.appendChild(countSpan);
        }
        reactionButton.addEventListener('click', () => handleReactionPillClick(targetId, targetType, reaction.emoji, parentCommentIdForReply));
        reactionsAreaEl.appendChild(reactionButton);
    });

    const addReactionBtn = document.createElement('button');
    addReactionBtn.className = 'comment-add-reaction-button';
    addReactionBtn.innerHTML = `<img src="Icons/Plus.svg" alt="Добавить еще реакцию">`;
    addReactionBtn.addEventListener('mouseover', (e) => showTooltip(e.currentTarget, { text: "Добавить еще реакцию" }));
    addReactionBtn.addEventListener('mouseout', hideTooltip);
    addReactionBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        showReactionMenu(addReactionBtn, targetId, targetType, parentCommentIdForReply);
    });
    reactionsAreaEl.appendChild(addReactionBtn);
}

async function handleReactionPillClick(targetId, targetType, emoji, parentCommentIdForReply = null) {
    const user = await auth.getCurrentUser();
    if (!user) return;

    const docId = getActiveDocId();
    const doc = getDocumentById(docId);
    if (!doc) return;

    const updatedComments = JSON.parse(JSON.stringify(doc.comments || []));
    let stateChanged = false;

    const targetComment = updatedComments.find(c => c.id === (parentCommentIdForReply || targetId));
    if (!targetComment) return;

    let targetObject = targetType === 'reply' ? targetComment.replies.find(r => r.id === targetId) : targetComment;
    if (!targetObject) return;
    
    if (!Array.isArray(targetObject.reactions)) targetObject.reactions = [];
    
    const reactionIndex = targetObject.reactions.findIndex(r => r.emoji === emoji);

    if (reactionIndex > -1) {
        const userIndex = targetObject.reactions[reactionIndex].users.indexOf(user.id);
        if (userIndex > -1) {
            targetObject.reactions[reactionIndex].users.splice(userIndex, 1);
            if (targetObject.reactions[reactionIndex].users.length === 0) {
                targetObject.reactions.splice(reactionIndex, 1);
            }
            stateChanged = true;
        }
    } 
    
    if (!stateChanged) {
        if (reactionIndex > -1) {
            targetObject.reactions[reactionIndex].users.push(user.id);
        } else {
            targetObject.reactions.push({ emoji: emoji, users: [user.id] });
        }
        stateChanged = true;
    }

    if (stateChanged) {
        const success = await supabaseClient.updateDocument(docId, { comments: updatedComments });
        if (success) {
            updateDocumentInState(docId, { comments: updatedComments });
            const targetPanel = (targetType === 'comment') ?
                document.querySelector(`.${COMMENT_PANEL_CLASS}[data-comment-id="${targetId}"]`) :
                document.querySelector(`.${COMMENT_REPLY_CLASS}[data-reply-id="${targetId}"]`);
            if (targetPanel) {
                const reactionsArea = targetPanel.querySelector('.comment-reactions-area');
                if (reactionsArea) renderCommentOrReplyReactions(targetId, targetType, reactionsArea, parentCommentIdForReply);
            }
        }
    }
}

export async function addReaction(targetId, targetType, emoji, parentCommentIdForReply = null) {
    const user = await auth.getCurrentUser();
    if (!user) return;

    const docId = getActiveDocId();
    const doc = getDocumentById(docId);
    if (!doc) return;

    const updatedComments = JSON.parse(JSON.stringify(doc.comments || []));
    const targetComment = updatedComments.find(c => c.id === (parentCommentIdForReply || targetId));
    if (!targetComment) return;

    let targetObject = targetType === 'reply' ? targetComment.replies.find(r => r.id === targetId) : targetComment;
    if (!targetObject) return;

    if (!Array.isArray(targetObject.reactions)) targetObject.reactions = [];
    let reactionObj = targetObject.reactions.find(r => r.emoji === emoji);

    if (reactionObj) {
        if (!reactionObj.users.includes(user.id)) {
            reactionObj.users.push(user.id);
        } else {
            return; 
        }
    } else {
        targetObject.reactions.push({ emoji: emoji, users: [user.id] });
    }
    
    const success = await supabaseClient.updateDocument(docId, { comments: updatedComments });
    if (success) {
        updateDocumentInState(docId, { comments: updatedComments });
        let targetPanel = (targetType === 'comment') ?
            document.querySelector(`.${COMMENT_PANEL_CLASS}[data-comment-id="${targetId}"]`) :
            document.querySelector(`.${COMMENT_REPLY_CLASS}[data-reply-id="${targetId}"]`);

        if (targetPanel) {
             const contentContainer = targetPanel.querySelector('.comment-content-container');
             if (contentContainer) {
                let reactionsArea = contentContainer.querySelector('.comment-reactions-area');
                if (!reactionsArea) {
                    reactionsArea = document.createElement('div');
                    reactionsArea.className = 'comment-reactions-area';
                    const bodyContent = contentContainer.querySelector('.comment-body-content');
                    if (bodyContent) {
                        bodyContent.appendChild(reactionsArea);
                    } else {
                         contentContainer.appendChild(reactionsArea);
                    }
                }
                reactionsArea.style.display = 'flex';
                renderCommentOrReplyReactions(targetId, targetType, reactionsArea, parentCommentIdForReply);
            }
        }
    }
}

function createCommentOrReplyHeader(data, isReply = false) {
    const headerElement = document.createElement('div');
    headerElement.className = 'comment-header';

    const authorTimeGroup = document.createElement('div');
    authorTimeGroup.className = 'comment-author-time-group';

    const commentAuthorDetailsGroup = document.createElement('div');
    commentAuthorDetailsGroup.className = 'comment-author-details';

    const authorNameSpan = document.createElement('span');
    authorNameSpan.className = 'comment-author';
    authorNameSpan.textContent = data.author || "Аноним";

    const timestampSpan = document.createElement('span');
    timestampSpan.className = 'comment-timestamp';
    timestampSpan.textContent = formatTimestamp(data.timestamp);

    commentAuthorDetailsGroup.appendChild(authorNameSpan);
    commentAuthorDetailsGroup.appendChild(timestampSpan);
    authorTimeGroup.appendChild(commentAuthorDetailsGroup);

    headerElement.appendChild(authorTimeGroup);

    const actionsContainer = document.createElement('div');
    actionsContainer.className = 'comment-reply-actions-hover-menu';

    const reactButton = document.createElement('button');
    reactButton.className = 'comment-action-button';
    reactButton.dataset.action = 'react';
    reactButton.innerHTML = `<img src="Icons/Reaction.svg" alt="Реакция">`;
    actionsContainer.appendChild(reactButton);
    reactButton.addEventListener('mouseover', (e) => showTooltip(e.currentTarget, { text: "Добавить реакцию" }));
    reactButton.addEventListener('mouseout', hideTooltip);

    if (!isReply) {
        const acceptButton = document.createElement('button');
        acceptButton.className = 'comment-action-button';
        acceptButton.dataset.action = 'accept';
        acceptButton.innerHTML = `<img src="Icons/check.svg" alt="Принять">`;
        actionsContainer.appendChild(acceptButton);
        acceptButton.addEventListener('mouseover', (e) => showTooltip(e.currentTarget, { text: "Принять комментарий" }));
        acceptButton.addEventListener('mouseout', hideTooltip);
    }

    const moreButton = document.createElement('button');
    moreButton.className = 'comment-action-button';
    moreButton.dataset.action = 'more';
    moreButton.innerHTML = `<img src="Icons/Menu.svg" alt="Еще">`;
    actionsContainer.appendChild(moreButton);
    moreButton.addEventListener('mouseover', (e) => showTooltip(e.currentTarget, { text: "Больше" }));
    moreButton.addEventListener('mouseout', hideTooltip);

    headerElement.appendChild(actionsContainer);

    return headerElement;
}

function setupExpandableText(textElement, numLines, collapsedClass, expandedClass) {
    if (!textElement || !textElement.parentNode) return;

    const originalHTML = textElement.innerHTML;

    textElement.classList.remove(expandedClass);
    textElement.classList.add(collapsedClass);
    textElement.style.maxHeight = '';
    textElement.style.overflow = '';

    requestAnimationFrame(() => {
        if (!document.body.contains(textElement)) return;

        const computedStyle = getComputedStyle(textElement);
        const lineHeightStyle = computedStyle.lineHeight;
        const fontSizeStyle = computedStyle.fontSize;
        let lineHeightPx = parseFloat(lineHeightStyle);

        if (lineHeightStyle.endsWith('em')) {
            lineHeightPx = parseFloat(lineHeightStyle) * parseFloat(fontSizeStyle);
        } else if (lineHeightStyle === 'normal' || !lineHeightPx || isNaN(lineHeightPx)) {
            lineHeightPx = parseFloat(fontSizeStyle) * 1.5;
        }
        if (isNaN(lineHeightPx) || lineHeightPx <= 0) lineHeightPx = parseFloat(fontSizeStyle) * 1.4;

        const maxAllowedHeight = lineHeightPx * numLines;
        const isOverflowing = textElement.scrollHeight > maxAllowedHeight + (lineHeightPx * 0.2);

        if (textElement._expandClickHandler) {
            textElement.removeEventListener('click', textElement._expandClickHandler);
            delete textElement._expandClickHandler;
        }

        if (isOverflowing) {
            textElement.classList.add(collapsedClass);
            textElement.classList.remove(expandedClass);
            textElement.style.cursor = 'pointer';

            textElement._expandClickHandler = function handleClickToExpand(event) {
                event.stopPropagation();
                const isCurrentlyCollapsed = textElement.classList.contains(collapsedClass);
                if (isCurrentlyCollapsed) {
                    textElement.innerHTML = originalHTML;
                    textElement.classList.remove(collapsedClass);
                    textElement.classList.add(expandedClass);
                    textElement.style.cursor = 'pointer';
                } else {
                    textElement.classList.remove(expandedClass);
                    textElement.classList.add(collapsedClass);
                    textElement.style.cursor = 'pointer';
                }
            };
            textElement.addEventListener('click', textElement._expandClickHandler);
        } else {
            textElement.innerHTML = originalHTML;
            textElement.classList.remove(collapsedClass, expandedClass);
            textElement.style.cursor = 'default';
        }
    });
}

function createCommentBody(commentData) {
    const bodyContentElement = document.createElement('div');
    bodyContentElement.className = 'comment-body-content';

    const textElement = document.createElement('div');
    textElement.className = 'comment-text';
    textElement.innerHTML = (commentData.text || "").replace(/\n/g, '<br>');
    bodyContentElement.appendChild(textElement);
    setupExpandableText(textElement, 2, 'text-collapsed', 'text-expanded');

    const reactionsAreaElement = document.createElement('div');
    reactionsAreaElement.className = 'comment-reactions-area';
    bodyContentElement.appendChild(reactionsAreaElement);

    return bodyContentElement;
}

function createCommentPanelDOM(commentData) {
    const panelElement = document.createElement('div');
    panelElement.className = COMMENT_PANEL_CLASS;
    panelElement.dataset.commentId = commentData.id;

    const contentContainer = document.createElement('div');
    contentContainer.className = 'comment-content-container';

    const headerWrapper = document.createElement('div');
    headerWrapper.className = COMMENT_HEADER_WRAPPER_CLASS;

    const avatarContainer = document.createElement('div');
    avatarContainer.className = 'comment-avatar-container';
    const avatarImg = document.createElement('img');
    avatarImg.src = 'Icons/User.svg';
    avatarImg.alt = commentData.author || "Аватар";
    avatarImg.className = 'comment-avatar';
    avatarContainer.appendChild(avatarImg);

    const headerElement = createCommentOrReplyHeader(commentData, false);
    headerWrapper.appendChild(avatarContainer);
    headerWrapper.appendChild(headerElement);

    const bodyWrapper = document.createElement('div');
    bodyWrapper.className = COMMENT_BODY_WRAPPER_CLASS;
    const bodyElement = createCommentBody(commentData);
    bodyWrapper.appendChild(bodyElement);

    contentContainer.appendChild(headerWrapper);
    contentContainer.appendChild(bodyWrapper);
    panelElement.appendChild(contentContainer);

    const reactionsArea = bodyElement.querySelector('.comment-reactions-area');
    renderCommentOrReplyReactions(commentData.id, 'comment', reactionsArea, null);

    return panelElement;
}

function createReplyPanelDOM(replyData, parentCommentId) {
    const replyElement = document.createElement('div');
    replyElement.className = COMMENT_REPLY_CLASS;
    replyElement.dataset.replyId = replyData.id;
    replyElement.dataset.parentCommentId = parentCommentId;
    if (replyData.parentReplyId) {
        replyElement.dataset.parentReplyId = replyData.parentReplyId;
    }

    const contentContainer = document.createElement('div');
    contentContainer.className = 'comment-content-container';

    const headerWrapper = document.createElement('div');
    headerWrapper.className = COMMENT_HEADER_WRAPPER_CLASS;

    const avatarContainer = document.createElement('div');
    avatarContainer.className = 'comment-avatar-container';
    const avatarImg = document.createElement('img');
    avatarImg.src = 'Icons/User.svg';
    avatarImg.alt = replyData.author || "Аватар";
    avatarImg.className = 'comment-avatar';
    avatarContainer.appendChild(avatarImg);

    const headerElement = createCommentOrReplyHeader(replyData, true);
    headerWrapper.appendChild(avatarContainer);
    headerWrapper.appendChild(headerElement);

    const bodyWrapper = document.createElement('div');
    bodyWrapper.className = COMMENT_BODY_WRAPPER_CLASS;
    const bodyElement = createCommentBody(replyData);
    bodyWrapper.appendChild(bodyElement);

    contentContainer.appendChild(headerWrapper);
    contentContainer.appendChild(bodyElement);
    replyElement.appendChild(contentContainer);

    const reactionsArea = bodyElement.querySelector('.comment-reactions-area');
    renderCommentOrReplyReactions(replyData.id, 'reply', reactionsArea, parentCommentId);

    return replyElement;
}


function createInputPanelDOM(parentCommentId, parentReplyId = null, isMainCommentInput = false) {
    const wrapperElement = document.createElement('div');
    wrapperElement.className = COMMENT_INPUT_PANEL_WRAPPER_CLASS;

    if (!isMainCommentInput) {
        wrapperElement.classList.add('comment-reply-input-panel');
    }
    if (parentCommentId) wrapperElement.dataset.parentCommentId = parentCommentId;
    if (parentReplyId) wrapperElement.dataset.parentReplyId = parentReplyId;

    const avatarContainer = document.createElement('div');
    avatarContainer.className = 'comment-avatar-container';
    const avatarImg = document.createElement('img');
    avatarImg.src = 'Icons/User.svg';
    avatarImg.alt = "User";
    avatarImg.className = 'comment-avatar';
    avatarContainer.appendChild(avatarImg);

    const textareaWrapper = document.createElement('div');
    textareaWrapper.className = 'comment-textarea-wrapper';
    
    const textarea = document.createElement('textarea');
    textarea.className = 'comment-textarea';
    textarea.placeholder = isMainCommentInput || !parentCommentId ? 'Комментировать...' : 'Ответить...';
    textarea.rows = 1;

    textareaWrapper.appendChild(textarea);
    
    wrapperElement.appendChild(avatarContainer);
    wrapperElement.appendChild(textareaWrapper);

    textarea.addEventListener('focus', () => textareaWrapper.classList.add(TEXTAREA_FOCUSED_CLASS));
    textarea.addEventListener('blur', () => {
        textareaWrapper.classList.remove(TEXTAREA_FOCUSED_CLASS);
    });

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
            const trimmedText = textarea.value.trim();
            if (trimmedText !== '') {
                if (isMainCommentInput) {
                    const tempCommentId = `c${Date.now()}`;
                    const tempRangeInfo = {
                        text: wrapperElement.dataset.highlightedText || "Новый комментарий без выделения",
                        blockId: wrapperElement.dataset.blockId || null,
                        startOffset: wrapperElement.dataset.startOffset ? parseInt(wrapperElement.dataset.startOffset, 10) : undefined,
                        endOffset: wrapperElement.dataset.endOffset ? parseInt(wrapperElement.dataset.endOffset, 10) : undefined
                    };
                    handleSendComment(tempCommentId, tempRangeInfo.text, textarea.value, tempRangeInfo, true);
                } else {
                    const currentParentCommentId = wrapperElement.dataset.parentCommentId;
                    const currentParentReplyId = wrapperElement.dataset.parentReplyId || null;
                    handleSendReply(currentParentCommentId, textarea.value, currentParentReplyId);
                }
                textarea.value = '';
                textarea.style.height = 'auto';
                textarea.style.height = `${parseFloat(getComputedStyle(textarea).minHeight)}px`;
                textareaWrapper.classList.remove(TEXTAREA_MULTILINE_CLASS);
            }
        } else if (event.key === 'Escape') {
            event.preventDefault();
            textarea.blur();
            if (isMainCommentInput) {
                hideActiveCommentPanel();
            }
        }
    });
    return { wrapperElement, textarea, textareaWrapper };
}

function showCommentInputPanel(commentId, highlightedText, range, rangeInfo) {
    const container = getFloatingCommentsContainer();
    if (!container) return;

    hideActiveCommentPanel();

    const { wrapperElement: inputPanel, textarea } = createInputPanelDOM(commentId, null, true);
    inputPanel.classList.add(COMMENT_GROUP_WRAPPER_CLASS); 
    inputPanel.dataset.mainCommentId = commentId;
    inputPanel.dataset.commentId = commentId;
    inputPanel.dataset.isMainInput = "true";

    if (rangeInfo) {
        inputPanel.dataset.highlightedText = rangeInfo.text || highlightedText || "";
        if (rangeInfo.blockId) inputPanel.dataset.blockId = rangeInfo.blockId;
        if (rangeInfo.startOffset !== undefined) inputPanel.dataset.startOffset = rangeInfo.startOffset;
        if (rangeInfo.endOffset !== undefined) inputPanel.dataset.endOffset = rangeInfo.endOffset;
    }
    
    container.appendChild(inputPanel);
    
    const highlightSpan = editorArea.querySelector(`.${COMMENT_HIGHLIGHT_CLASS}[data-comment-id="${commentId}"]`);
    if (highlightSpan) {
        positionCommentThread(inputPanel, highlightSpan);
    }

    activeCommentPanelIds = [commentId];
    textarea.focus();
}

async function handleSendComment(commentId, highlightedText, commentText, rangeInfo, isNewMainComment = false) {
    const trimmedComment = commentText.trim();
    if (!trimmedComment) return;
    
    const user = await auth.getCurrentUser();
    if (!user) return;

    const currentDocId = getActiveDocId();
    const doc = getDocumentById(currentDocId);
    if (!doc) return;

    const commentData = {
        id: commentId,
        user_id: user.id,
        highlightedText: rangeInfo.text || highlightedText,
        text: trimmedComment,
        author: user.user_metadata?.full_name || user.email,
        timestamp: Date.now(),
        replies: [],
        reactions: [],
        blockId: rangeInfo.blockId,
        startOffset: rangeInfo.startOffset,
        endOffset: rangeInfo.endOffset
    };

    const updatedComments = [...(doc.comments || []), commentData];
    const success = await supabaseClient.updateDocument(currentDocId, { comments: updatedComments });

    if (success) {
        updateDocumentInState(currentDocId, { comments: updatedComments });
        const freshCommentData = getCommentById(commentId);
        if (freshCommentData) {
            const container = getFloatingCommentsContainer();
            renderCommentGroup(freshCommentData, true, container);
            activeCommentPanelIds = [commentId];
            updateCommentIndicator(freshCommentData.blockId);
        }
    }
}

async function handleSendReply(parentCommentId, replyText, parentReplyId = null) {
    const trimmedReply = replyText.trim();
    if (!trimmedReply) return;

    const user = await auth.getCurrentUser();
    if (!user) return;

    const currentDocId = getActiveDocId();
    const doc = getDocumentById(currentDocId);
    if (!doc) return;

    const updatedComments = JSON.parse(JSON.stringify(doc.comments || []));
    const parentComment = updatedComments.find(c => c.id === parentCommentId);
    if (!parentComment) return;

    if (!parentComment.replies) parentComment.replies = [];
    const newReplyId = `${parentCommentId}-r${Date.now()}`;

    const replyData = {
        id: newReplyId,
        user_id: user.id,
        parentCommentId: parentCommentId,
        parentReplyId: parentReplyId || null,
        text: trimmedReply,
        author: user.user_metadata?.full_name || user.email,
        timestamp: Date.now(),
        reactions: []
    };

    parentComment.replies.push(replyData);
    const success = await supabaseClient.updateDocument(currentDocId, { comments: updatedComments });

    if (success) {
        updateDocumentInState(currentDocId, { comments: updatedComments });
        const parentCommentData = getCommentById(parentCommentId);
        if (parentCommentData) {
            const sidebar = getCommentSidebar();
            const floatingContainer = getFloatingCommentsContainer();
            const existingSidebarThread = sidebar.querySelector(`[data-main-comment-id="${parentCommentId}"]`);
            const targetContainer = existingSidebarThread ? sidebar : floatingContainer;
            renderCommentGroup(parentCommentData, true, targetContainer);
            updateCommentIndicator(parentCommentData.blockId);
        }
    }
}

function createToggleRepliesButtons(groupWrapper) {
    const toggleContainer = document.createElement('div');
    toggleContainer.className = 'toggle-replies-container';

    const showButton = document.createElement('button');
    showButton.textContent = 'Показать ответы';
    showButton.className = `${TOGGLE_REPLIES_BUTTON_CLASS} show-replies hidden`;

    const hideButton = document.createElement('button');
    hideButton.textContent = 'Скрыть ответы';
    hideButton.className = `${TOGGLE_REPLIES_BUTTON_CLASS} hide-replies`;

    const repliesContainer = groupWrapper.querySelector(`.${COMMENT_REPLIES_CONTAINER_CLASS}`);

    showButton.addEventListener('click', () => {
        if (repliesContainer) {
            repliesContainer.classList.remove(REPLIES_HIDDEN_CLASS);
            const replyTextElements = repliesContainer.querySelectorAll('.comment-reply .comment-text');
            replyTextElements.forEach(textEl => {
                setupExpandableText(textEl, 2, 'text-collapsed', 'text-expanded');
            });
        }
        showButton.classList.add('hidden');
        hideButton.classList.remove('hidden');
        requestAnimationFrame(repositionActiveStack);
    });

    hideButton.addEventListener('click', () => {
        if (repliesContainer) {
            repliesContainer.classList.add(REPLIES_HIDDEN_CLASS);
        }
        hideButton.classList.add('hidden');
        showButton.classList.remove('hidden');
        requestAnimationFrame(repositionActiveStack);
    });

    toggleContainer.appendChild(showButton);
    toggleContainer.appendChild(hideButton);

    return toggleContainer;
}

export function renderCommentGroup(commentData, forceExpand = false, targetContainer) {
    if (!targetContainer) return null;

    const existingElement = targetContainer.querySelector(`.${COMMENT_GROUP_WRAPPER_CLASS}[data-main-comment-id="${commentData.id}"]`);

    const newGroupWrapper = document.createElement('div');
    newGroupWrapper.className = COMMENT_GROUP_WRAPPER_CLASS;
    newGroupWrapper.dataset.mainCommentId = commentData.id;

    const mainCommentPanel = createCommentPanelDOM(commentData);
    newGroupWrapper.appendChild(mainCommentPanel);

    const repliesContainer = document.createElement('div');
    repliesContainer.className = COMMENT_REPLIES_CONTAINER_CLASS;
    if (!forceExpand) {
        repliesContainer.classList.add(REPLIES_HIDDEN_CLASS);
    }
    newGroupWrapper.appendChild(repliesContainer);

    const replies = (commentData.replies || []).sort((a, b) => a.timestamp - b.timestamp);
    replies.forEach(replyData => {
        const replyElement = createReplyPanelDOM(replyData, commentData.id);
        repliesContainer.appendChild(replyElement);
    });

    const lastReply = replies.length > 0 ? replies[replies.length - 1] : null;
    const { wrapperElement: replyInputPanel } = createInputPanelDOM(commentData.id, lastReply ? lastReply.id : null);
    newGroupWrapper.appendChild(replyInputPanel);

    if (replies.length > 0) {
        const toggleButtons = createToggleRepliesButtons(newGroupWrapper);
        newGroupWrapper.appendChild(toggleButtons);
        const showButton = toggleButtons.querySelector('.show-replies');
        const hideButton = toggleButtons.querySelector('.hide-replies');
        if (forceExpand) {
            showButton.classList.add('hidden');
            hideButton.classList.remove('hidden');
            repliesContainer.classList.remove(REPLIES_HIDDEN_CLASS);
        } else {
            showButton.classList.remove('hidden');
            hideButton.classList.add('hidden');
            repliesContainer.classList.add(REPLIES_HIDDEN_CLASS);
        }
    }

    if (existingElement) {
        targetContainer.replaceChild(newGroupWrapper, existingElement);
    } else {
        targetContainer.appendChild(newGroupWrapper);
    }

    if (targetContainer.id === FLOATING_COMMENTS_CONTAINER_ID) {
        const highlightSpan = editorArea.querySelector(`.${COMMENT_HIGHLIGHT_CLASS}[data-comment-id="${commentData.id}"]`);
        if(highlightSpan) {
            positionCommentThread(newGroupWrapper, highlightSpan);
        }
    } else {
        newGroupWrapper.style.position = 'relative';
        newGroupWrapper.style.top = 'auto';
        newGroupWrapper.style.left = 'auto';
    }
    
    updateCommentIndicator(commentData.blockId);
    return newGroupWrapper;
}

export function showCommentEditPanel(commentData) {
    const container = document.querySelector(`[data-main-comment-id="${commentData.id}"]`);
    if (!container || !commentData || !commentData.id) return;
    cleanupOtherEditingInterfaces(commentData.id, false);

    const mainCommentPanel = container.querySelector(`.${COMMENT_PANEL_CLASS}[data-comment-id="${commentData.id}"]:not(.${COMMENT_EDIT_PANEL_CLASS})`);
    if (!mainCommentPanel) {
        return;
    }

    const contentContainer = mainCommentPanel.querySelector('.comment-content-container');
    const bodyContent = mainCommentPanel.querySelector('.comment-body-content');

    if (!contentContainer || !bodyContent) {
        return;
    }

    if (activeCommentEditingTextareaWrapper && activeCommentEditingTextareaWrapper.dataset.editingCommentId === commentData.id) {
        const textareaInEdit = activeCommentEditingTextareaWrapper.querySelector('.comment-textarea');
        if (textareaInEdit) textareaInEdit.focus();
        return;
    }

    bodyContent.style.display = 'none';

    const textareaWrapper = document.createElement('div');
    textareaWrapper.className = 'comment-textarea-wrapper';
    textareaWrapper.dataset.editingCommentId = commentData.id;

    textareaWrapper.addEventListener('mousedown', (event) => {
        event.stopPropagation();
    });

    const newTextarea = document.createElement('textarea');
    newTextarea.className = 'comment-textarea';
    newTextarea.value = commentData.text.replace(/<br\s*\/?>/gi, "\n");
    newTextarea.rows = 1;

    const updateButton = document.createElement('button');
    updateButton.className = 'comment-send-button';
    updateButton.innerHTML = '<img src="Icons/Send.svg" alt="Сохранить">';
    updateButton.addEventListener('mouseover', (e) => showTooltip(e.currentTarget, { text: "Сохранить изменения" }));
    updateButton.addEventListener('mouseout', hideTooltip);


    textareaWrapper.appendChild(newTextarea);
    textareaWrapper.appendChild(updateButton);

    contentContainer.appendChild(textareaWrapper);
    activeCommentEditingTextareaWrapper = textareaWrapper;

    newTextarea.addEventListener('focus', () => textareaWrapper.classList.add(TEXTAREA_FOCUSED_CLASS));
    newTextarea.addEventListener('blur', () => textareaWrapper.classList.remove(TEXTAREA_FOCUSED_CLASS));

    const initialText = newTextarea.value;
    updateButton.disabled = true;

    newTextarea.addEventListener('input', () => {
        newTextarea.style.height = 'auto';
        const maxHeight = parseFloat(getComputedStyle(newTextarea).maxHeight);
        newTextarea.style.height = `${Math.min(newTextarea.scrollHeight, maxHeight)}px`;
        updateButton.disabled = newTextarea.value.trim() === initialText.trim() || newTextarea.value.trim() === '';
        const initialHeight = parseFloat(getComputedStyle(newTextarea).minHeight);
        if (newTextarea.scrollHeight > initialHeight + 5) {
            textareaWrapper.classList.add(TEXTAREA_MULTILINE_CLASS);
        } else {
            textareaWrapper.classList.remove(TEXTAREA_MULTILINE_CLASS);
        }
    });

    updateButton.addEventListener('click', () => {
        recentlySavedEdit = true;
        handleUpdateComment(commentData.id, newTextarea.value);
        setTimeout(() => { recentlySavedEdit = false; }, 0);
    });

    newTextarea.addEventListener('keydown', (event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
            event.preventDefault();
            event.stopPropagation();
            newTextarea.select();
            return;
        }
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            if (!updateButton.disabled) {
                recentlySavedEdit = true;
                updateButton.click();
            }
        } else if (event.key === 'Escape') {
            event.preventDefault();
            if (activeCommentEditingTextareaWrapper && document.body.contains(activeCommentEditingTextareaWrapper)) {
                activeCommentEditingTextareaWrapper.remove();
            }
            activeCommentEditingTextareaWrapper = null;
            bodyContent.style.display = 'flex';
        }
    });

    newTextarea.focus();
    newTextarea.select();
    newTextarea.style.height = 'auto';
    const currentScrollHeight = newTextarea.scrollHeight;
    const maxHeight = parseFloat(getComputedStyle(newTextarea).maxHeight);
    newTextarea.style.height = `${Math.min(currentScrollHeight, maxHeight)}px`;

    const initialMinHeight = parseFloat(getComputedStyle(newTextarea).minHeight);
     if (currentScrollHeight > initialMinHeight + 5) {
        textareaWrapper.classList.add(TEXTAREA_MULTILINE_CLASS);
    } else {
        textareaWrapper.classList.remove(TEXTAREA_MULTILINE_CLASS);
    }
}

async function handleUpdateComment(commentId, newText) {
    const trimmedText = newText.trim();
    if (!trimmedText) {
        showNotification("Текст комментария не может быть пустым.", "Icons/Alert.svg");
        const editWrapper = document.querySelector(`.comment-textarea-wrapper[data-editing-comment-id="${commentId}"]`);
        const textareaInEdit = editWrapper?.querySelector('.comment-textarea');
        if(textareaInEdit) textareaInEdit.focus();
        return;
    }

    const docId = getActiveDocId();
    const doc = getDocumentById(docId);
    if (!doc) return;

    const updatedComments = JSON.parse(JSON.stringify(doc.comments || []));
    const commentToUpdate = updatedComments.find(c => c.id === commentId);
    if (!commentToUpdate) return;

    commentToUpdate.text = trimmedText;
    commentToUpdate.timestamp = Date.now();

    const success = await supabaseClient.updateDocument(docId, { comments: updatedComments });

    if (success) {
        updateDocumentInState(docId, { comments: updatedComments });
        
        if (activeCommentEditingTextareaWrapper && activeCommentEditingTextareaWrapper.dataset.editingCommentId === commentId) {
            activeCommentEditingTextareaWrapper.remove();
            activeCommentEditingTextareaWrapper = null;
        }

        if (mainCommentPanel) {
            const bodyContent = mainCommentPanel.querySelector('.comment-body-content');
            const commentTextEl = bodyContent?.querySelector('.comment-text');
            if (commentTextEl) {
                commentTextEl.innerHTML = trimmedText.replace(/\n/g, '<br>');
                setupExpandableText(commentTextEl, 2, 'text-collapsed', 'text-expanded');
            }
            if (bodyContent) bodyContent.style.display = 'flex';
        }
    } else {
        showNotification("Не удалось обновить комментарий.", "Icons/Alert.svg");
    }
}

export function showReplyEditPanel(replyData, parentCommentId, replyElement) {
    if (!replyElement || !replyData || !replyData.id || !parentCommentId) {
        return;
    }
    cleanupOtherEditingInterfaces(replyData.id, true);

    const contentContainer = replyElement.querySelector('.comment-content-container');
    const bodyContent = replyElement.querySelector('.comment-body-content');

    if (!contentContainer || !bodyContent) {
        return;
    }

    if (activeReplyEditingTextareaWrapper && activeReplyEditingTextareaWrapper.dataset.editingReplyId === replyData.id) {
        const textareaInEdit = activeReplyEditingTextareaWrapper.querySelector('.comment-textarea');
        if (textareaInEdit) textareaInEdit.focus();
        return;
    }

    bodyContent.style.display = 'none';

    const textareaWrapper = document.createElement('div');
    textareaWrapper.className = 'comment-textarea-wrapper';
    textareaWrapper.dataset.editingReplyId = replyData.id;
    textareaWrapper.dataset.editingParentCommentId = parentCommentId;

    textareaWrapper.addEventListener('mousedown', (event) => {
        event.stopPropagation();
    });

    const newTextarea = document.createElement('textarea');
    newTextarea.className = 'comment-textarea';
    newTextarea.value = replyData.text.replace(/<br\s*\/?>/gi, "\n");
    newTextarea.rows = 1;
    newTextarea.placeholder = "Редактировать ответ...";

    const updateButton = document.createElement('button');
    updateButton.className = 'comment-send-button';
    updateButton.innerHTML = '<img src="Icons/Send.svg" alt="Сохранить">';
    updateButton.addEventListener('mouseover', (e) => showTooltip(e.currentTarget, { text: "Сохранить изменения" }));
    updateButton.addEventListener('mouseout', hideTooltip);


    textareaWrapper.appendChild(newTextarea);
    textareaWrapper.appendChild(updateButton);

    contentContainer.appendChild(textareaWrapper);
    activeReplyEditingTextareaWrapper = textareaWrapper;

    newTextarea.addEventListener('focus', () => textareaWrapper.classList.add(TEXTAREA_FOCUSED_CLASS));
    newTextarea.addEventListener('blur', () => textareaWrapper.classList.remove(TEXTAREA_FOCUSED_CLASS));

    const initialText = newTextarea.value;
    updateButton.disabled = true;

    newTextarea.addEventListener('input', () => {
        newTextarea.style.height = 'auto';
        const maxHeight = parseFloat(getComputedStyle(newTextarea).maxHeight);
        newTextarea.style.height = `${Math.min(newTextarea.scrollHeight, maxHeight)}px`;
        updateButton.disabled = newTextarea.value.trim() === initialText.trim() || newTextarea.value.trim() === '';
        const initialHeight = parseFloat(getComputedStyle(newTextarea).minHeight);
        if (newTextarea.scrollHeight > initialHeight + 5) {
            textareaWrapper.classList.add(TEXTAREA_MULTILINE_CLASS);
        } else {
            textareaWrapper.classList.remove(TEXTAREA_MULTILINE_CLASS);
        }
    });

    updateButton.addEventListener('click', () => {
        recentlySavedEdit = true;
        handleUpdateReply(parentCommentId, replyData.id, newTextarea.value);
        setTimeout(() => { recentlySavedEdit = false; }, 0);
    });

    newTextarea.addEventListener('keydown', (event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
            event.preventDefault();
            event.stopPropagation();
            newTextarea.select();
            return;
        }
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            if (!updateButton.disabled) {
                recentlySavedEdit = true;
                updateButton.click();
            }
        } else if (event.key === 'Escape') {
            event.preventDefault();
            if (activeReplyEditingTextareaWrapper && document.body.contains(activeReplyEditingTextareaWrapper)) {
                activeReplyEditingTextareaWrapper.remove();
            }
            activeReplyEditingTextareaWrapper = null;
            bodyContent.style.display = 'flex';
        }
    });

    newTextarea.focus();
    newTextarea.select();
    newTextarea.style.height = 'auto';
    const currentScrollHeight = newTextarea.scrollHeight;
    const maxHeight = parseFloat(getComputedStyle(newTextarea).maxHeight);
    newTextarea.style.height = `${Math.min(currentScrollHeight, maxHeight)}px`;

    const initialMinHeight = parseFloat(getComputedStyle(newTextarea).minHeight);
     if (currentScrollHeight > initialMinHeight + 5) {
        textareaWrapper.classList.add(TEXTAREA_MULTILINE_CLASS);
    } else {
        textareaWrapper.classList.remove(TEXTAREA_MULTILINE_CLASS);
    }
}

async function handleUpdateReply(parentCommentId, replyId, newText) {
    const trimmedText = newText.trim();
    if (!trimmedText) {
        showNotification("Текст ответа не может быть пустым.", "Icons/Alert.svg");
        return;
    }

    const docId = getActiveDocId();
    const doc = getDocumentById(docId);
    if (!doc) return;

    const updatedComments = JSON.parse(JSON.stringify(doc.comments || []));
    const parentComment = updatedComments.find(c => c.id === parentCommentId);
    if (!parentComment || !parentComment.replies) return;

    const replyToUpdate = parentComment.replies.find(r => r.id === replyId);
    if (!replyToUpdate) return;

    replyToUpdate.text = trimmedText;
    replyToUpdate.timestamp = Date.now();

    const success = await supabaseClient.updateDocument(docId, { comments: updatedComments });

    if (success) {
        updateDocumentInState(docId, { comments: updatedComments });

        if (activeReplyEditingTextareaWrapper && activeReplyEditingTextareaWrapper.dataset.editingReplyId === replyId) {
            activeReplyEditingTextareaWrapper.remove();
            activeReplyEditingTextareaWrapper = null;
        }

        const replyElement = document.querySelector(`.${COMMENT_REPLY_CLASS}[data-reply-id="${replyId}"][data-parent-comment-id="${parentCommentId}"]`);
        if (replyElement) {
            const bodyContent = replyElement.querySelector('.comment-body-content');
            const commentTextEl = bodyContent?.querySelector('.comment-text');
            if (commentTextEl) {
                commentTextEl.innerHTML = trimmedText.replace(/\n/g, '<br>');
                setupExpandableText(commentTextEl, 2, 'text-collapsed', 'text-expanded');
            }
            if (bodyContent) bodyContent.style.display = 'flex';
        }
    } else {
        showNotification("Не удалось обновить ответ.", "Icons/Alert.svg");
    }
}

function handleSidebarCommentActionClick(event) {
    const actionButton = event.target.closest('.comment-action-button');
    if (!actionButton) return;

    const parentCommentOrReplyElement = actionButton.closest(`.${COMMENT_PANEL_CLASS}, .${COMMENT_REPLY_CLASS}`);
    if (parentCommentOrReplyElement) {
        handleCommentActionClick(event, parentCommentOrReplyElement);
    }
}

export function initializeComments() {
    const container = getCommentSidebar();
    if (container) {
        container.addEventListener('click', handleSidebarCommentActionClick);
    }

    const floatingContainer = getFloatingCommentsContainer();
    if (floatingContainer) {
        floatingContainer.addEventListener('click', handleSidebarCommentActionClick);
    }

    loadCommentsForDocument(getActiveDocId());
    if (editorArea) {
        editorArea.addEventListener('click', (event) => {
            const highlightSpan = event.target.closest(`.${COMMENT_HIGHLIGHT_CLASS}[data-comment-id]`);
            if (highlightSpan) {
                const commentId = highlightSpan.dataset.commentId;
                if (commentId) {
                    event.stopPropagation();
                    event.preventDefault();
                    handleHighlightClick(commentId);
                }
            }
        });
    }

    document.addEventListener('mousedown', (event) => {
        const currentFloatingContainer = getFloatingCommentsContainer();
        if (activeCommentPanelIds.length > 0 && currentFloatingContainer && !currentFloatingContainer.contains(event.target) && !event.target.closest(`.${COMMENT_HIGHLIGHT_CLASS}, .${COMMENT_INDICATOR_CLASS}, .comment-action-context-menu`)) {
            hideActiveCommentPanel();
        }
    });
}

export async function startCommenting(range) {
    if (!range || range.collapsed) return;
    const user = await auth.getCurrentUser();
    if (!user) {
        alert("Пожалуйста, войдите в систему, чтобы оставлять комментарии.");
        return;
    }
    hideActiveCommentPanel();
    const commentId = `c${Date.now()}`;
    const highlightResult = applyHighlight(range.cloneRange(), commentId);
    if (highlightResult.success) {
        showCommentInputPanel(commentId, highlightResult.text, range, highlightResult);
    } else {
        alert("Не удалось применить выделение для комментария. Попробуйте выделить другой фрагмент.");
    }
}

export function loadCommentsForDocument(docId) {
    clearCommentSidebar();
    if (editorArea) {
        editorArea.querySelectorAll(`.${COMMENT_HIGHLIGHT_CLASS}[data-comment-id]`).forEach(span => unwrapElement(span));
        editorArea.normalize();
    }

    if (docId === null) {
        return;
    }

    const comments = getCommentsForDoc(docId);
    comments.forEach(commentData => {
        restoreHighlight(commentData);
    });
    updateAllCommentIndicators(docId);
}

export function handleHighlightClick(commentId) {
    if (activeCommentPanelIds.includes(commentId)) {
        return;
    }
    hideActiveCommentPanel();
    
    const commentData = getCommentById(commentId);
    if (!commentData) return;

    const editorContainer = document.querySelector('.editor-container');
    const isSidebarOpen = !editorContainer.classList.contains('comment-sidebar-collapsed');

    if (isSidebarOpen) {
        const sidebar = getCommentSidebar();
        let threadWrapper = sidebar.querySelector(`[data-main-comment-id="${commentId}"]`);
        if (!threadWrapper) {
            renderCommentGroup(commentData, true, sidebar);
            threadWrapper = sidebar.querySelector(`[data-main-comment-id="${commentId}"]`);
        }
        if (threadWrapper) {
            threadWrapper.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    } else {
        const floatingContainer = getFloatingCommentsContainer();
        renderCommentGroup(commentData, false, floatingContainer);
    }
    activeCommentPanelIds = [commentId];
}

export async function updateCommentHighlightText(commentId, newText) {
    if (!commentId || typeof newText !== 'string') {
        return;
    }

    const docId = getActiveDocId();
    const doc = getDocumentById(docId);
    if (!doc) return;

    const updatedComments = JSON.parse(JSON.stringify(doc.comments || []));
    const commentToUpdate = updatedComments.find(c => c.id === commentId);
    if (!commentToUpdate) return;

    commentToUpdate.highlightedText = newText;
    
    const success = await supabaseClient.updateDocument(docId, { comments: updatedComments });
    if (success) {
        updateDocumentInState(docId, { comments: updatedComments });
    }
}

function cleanupOtherEditingInterfaces(currentId, isReply) {
    if (activeCommentEditingTextareaWrapper && (!isReply || activeCommentEditingTextareaWrapper.dataset.editingCommentId !== currentId)) {
        const commentId = activeCommentEditingTextareaWrapper.dataset.editingCommentId;
        const panel = document.querySelector(`.${COMMENT_PANEL_CLASS}[data-comment-id="${commentId}"] .comment-body-content`);
        if (panel) panel.style.display = 'flex';
        activeCommentEditingTextareaWrapper.remove();
        activeCommentEditingTextareaWrapper = null;
    }
    if (activeReplyEditingTextareaWrapper && (isReply || activeReplyEditingTextareaWrapper.dataset.editingReplyId !== currentId)) {
        const replyId = activeReplyEditingTextareaWrapper.dataset.editingReplyId;
        const panel = document.querySelector(`.${COMMENT_REPLY_CLASS}[data-reply-id="${replyId}"] .comment-body-content`);
        if (panel) panel.style.display = 'flex';
        activeReplyEditingTextareaWrapper.remove();
        activeReplyEditingTextareaWrapper = null;
    }
}

export function renderAllCommentsForDocument(docId) {
    const container = getCommentSidebar();
    if (!container) return;
    clearCommentSidebar();
    const comments = getCommentsForDoc(docId);
    comments.forEach(comment => renderCommentGroup(comment, false, container));
    checkAndToggleSidebar();
}

export function clearCommentSidebar() {
    const container = getCommentSidebar();
    if (container) {
        container.innerHTML = '';
    }
    const floatingContainer = getFloatingCommentsContainer();
    if (floatingContainer) {
        floatingContainer.innerHTML = '';
    }
    activeCommentPanelIds = [];
}