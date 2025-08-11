import {
    addNewDocButton,
    currentDocTitleElement,
    editorArea,
    mainContent
} from './domElements.js';
import {
    focusAtStart
} from './utils.js';
import {
    getEditableContentElement,
    getToggleTitleElement,
    updatePlaceholderVisibility,
    getCalloutPrimaryContentElement,
    getBlockElement as getBlockElementUtil
} from './blockUtils.js';
import {
    renderInitialDocList,
    initializeSidebarControls
} from './sidebarController.js';
import {
    debouncedUpdateTitle,
    updateDocumentTitle
} from './titleController.js';
import {
    createNewDocument,
    debouncedSave,
    loadDocument
} from './documentManager.js';
import * as supabaseClient from './supabaseClient.js';
import { setDocuments } from './state.js';
import * as auth from './auth.js';
import {
    initializeSelectionManager,
    handleBlockCmdCtrlClick,
    startTextSelection,
    getBlockIdsInOrder
} from './selectionManager.js';
import {
    setupGlobalKeyboardListeners,
    handleBlockKeyDown
} from './eventHandlers/keyboardHandler.js';
import {
    handleInlineMarkdown
} from './eventHandlers/standardInputHandler.js';
import {
    handlePaste
} from './eventHandlers/pasteHandler.js';
import {
    handleCheckboxClick,
    handleToggleIndicatorClick,
    handleBlockFocus
} from './eventHandlers/miscHandlers.js';
import {
    initializeSlashMenu,
    hideMenu as hideSlashMenu
} from './slashMenuController.js';
import {
    initializeDragAndDrop
} from './eventHandlers/dragAndDropHandler.js';
import {
    initializeHandleContextMenu,
    showHandleContextMenu,
    hideHandleContextMenu,
    isHandleContextMenuActive
} from './handleContextMenuController.js';
import {
    initializeImageMenu,
    showImageMenu,
    hideImageMenu
} from './imageMenuController.js';
import {
    initializeTextContextMenu,
    hideMenu as hideTextContextMenu
} from './textContextMenuController.js';
import {
    initializeColorMenu,
    hideColorMenuExport as hideColorMenu
} from './colorMenuController.js';
import {
    initializeLinkMenu,
    hideMenu as hideLinkMenu,
    isLinkMenuVisible
} from './linkMenuController.js';
import {
    initializeLinkHoverMenu,
    showMenu as showLinkHoverMenu,
    hideMenu as hideLinkHoverMenu
} from './linkHoverMenuController.js';
import {
    initializeLinkEditMenu,
    hideMenu as hideLinkEditMenu,
    isLinkEditMenuVisible
} from './linkEditMenuController.js';
import {
    initializeComments,
    handleHighlightClick,
    updateCommentHighlightText,
    renderCommentGroup,
    clearCommentSidebar,
    hideActiveCommentPanel
} from './commentController.js';
import {
    initializeCommentActionMenus,
    handleCommentActionClick,
    hideCommentContextMenus
} from './commentActionMenuController.js';
import {
    initializeReactionMenu,
    hideMenu as hideReactionMenu,
    isReactionMenuVisible
} from './reactionMenuController.js';
import {
    getActiveDocId,
    getCommentById,
    getSuggestEditMode,
    getSuggestionsForDoc,
    getCommentsForDoc,
    getSuggestionById,
    getSelectedBlockIds
} from './state.js';
import {
    INTERNAL_LINK_PREFIX
} from './config.js';
import {
    initializeSuggestionController,
    handleSuggestionHighlightClick,
    handleSuggestionActionClick,
    hideSuggestionActionContextMenu
} from './suggestions/suggestionEvents.js';
import {
    renderSuggestionThread,
    clearSuggestionSidebar,
    hideActiveSuggestionPanel,
    getFloatingSuggestionsContainer
} from './suggestions/suggestionUI.js';
import {
    finalizeCurrentSuggestion
} from './suggestions/suggestionManager.js';
import { initializeTrashMenu } from './trashMenuController.js';
import { initializeInboxMenu, hideMenu as hideInboxMenu } from './inboxMenuController.js';

let currentlyHoveredBlockId = null;

function createLoginOverlay() {
    let overlay = document.getElementById('login-overlay');
    if (overlay) return overlay;

    overlay = document.createElement('div');
    overlay.id = 'login-overlay';
    overlay.style.position = 'fixed';
    overlay.style.top = '0';
    overlay.style.left = '0';
    overlay.style.width = '100%';
    overlay.style.height = '100%';
    overlay.style.backgroundColor = 'rgba(250, 246, 239, 0.9)';
    overlay.style.display = 'flex';
    overlay.style.alignItems = 'center';
    overlay.style.justifyContent = 'center';
    overlay.style.zIndex = '2000';

    const loginBox = document.createElement('div');
    loginBox.style.padding = '40px';
    loginBox.style.backgroundColor = '#FFFFFF';
    loginBox.style.borderRadius = '24px';
    loginBox.style.boxShadow = '0 4px 20px rgba(0, 0, 0, 0.1)';
    loginBox.style.textAlign = 'center';

    const title = document.createElement('h2');
    title.textContent = 'Добро пожаловать в Doca';
    title.style.marginBottom = '20px';

    const googleButton = document.createElement('button');
    googleButton.textContent = 'Войти через Google';
    googleButton.style.padding = '10px 20px';
    googleButton.style.border = '1px solid #ccc';
    googleButton.style.borderRadius = '8px';
    googleButton.style.cursor = 'pointer';
    googleButton.addEventListener('click', auth.signInWithGoogle);

    loginBox.appendChild(title);
    loginBox.appendChild(googleButton);
    overlay.appendChild(loginBox);
    document.body.appendChild(overlay);
    return overlay;
}

function updateUIForAuthState(user) {
    const loginOverlay = createLoginOverlay();
    const appWrapper = document.querySelector('.app-wrapper');
    const profileSection = document.getElementById('profile-section');
    const profileName = profileSection.querySelector('.profile-name');

    if (user) {
        loginOverlay.style.display = 'none';
        appWrapper.style.display = 'flex';
        profileName.textContent = user.user_metadata?.full_name || user.email;
        
        profileSection.onclick = () => auth.signOut();
        profileSection.style.cursor = 'pointer';

        loadInitialData();
    } else {
        loginOverlay.style.display = 'flex';
        appWrapper.style.display = 'none';
        profileName.textContent = 'Войти';
        profileSection.onclick = () => { loginOverlay.style.display = 'flex'; };
        profileSection.style.cursor = 'pointer';
    }
}

async function loadInitialData() {
    const docs = await supabaseClient.getDocuments();
    if (docs) {
        setDocuments(docs);
        renderInitialDocList();
    }
}

function renderRightSidebarContent() {
    const docId = getActiveDocId();
    const sidebar = document.getElementById('comment-sidebar');
    if (!sidebar || docId === null) {
        if (sidebar) sidebar.innerHTML = '';
        return;
    }

    const comments = getCommentsForDoc(docId);
    const suggestions = getSuggestionsForDoc(docId).filter(s => s.status === 'pending');

    const commentsWithType = comments.map(c => ({ ...c, itemType: 'comment' }));
    const suggestionsWithType = suggestions.map(s => ({ ...s, itemType: 'suggestion' }));

    const combinedItems = [...commentsWithType, ...suggestionsWithType];

    combinedItems.sort((a, b) => a.timestamp - b.timestamp);

    sidebar.innerHTML = '';

    combinedItems.forEach(item => {
        if (item.itemType === 'comment') {
            renderCommentGroup(item, false, sidebar);
        } else if (item.itemType === 'suggestion') {
            renderSuggestionThread(item, sidebar);
        }
    });
}


function handleEditorCopy(event) {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const selectedBlockIds = getSelectedBlockIds();
    let htmlToCopy = '';
    let textToCopy = '';

    if (!selection.isCollapsed) {
        const range = selection.getRangeAt(0);
        const fragment = range.cloneContents();
        const tempDiv = document.createElement('div');
        tempDiv.appendChild(fragment);
        htmlToCopy = tempDiv.innerHTML;
        textToCopy = tempDiv.innerText;
    } else if (selectedBlockIds.size > 0) {
        const orderedIds = getBlockIdsInOrder(editorArea);
        const htmlParts = [];
        const textParts = [];
        let currentListType = null;

        orderedIds.forEach(id => {
            if (selectedBlockIds.has(id)) {
                const block = editorArea.querySelector(`.editor-block[data-block-id="${id}"]`);
                if (!block) return;

                const blockType = block.dataset.blockType || 'p';
                const listType = block.dataset.listType;
                let contentElement;
                let contentHTML = '';
                let contentText = '';

                if (blockType === 'image') {
                    const img = block.querySelector('img');
                    if (img) {
                        htmlParts.push(img.outerHTML);
                        textParts.push('[Image]');
                    }
                    if (currentListType) {
                        const oldTag = currentListType === 'ol' ? 'ol' : 'ul';
                        htmlParts.push(`</${oldTag}>`);
                        currentListType = null;
                    }
                    return;
                }

                if (blockType === 'toggle') {
                    contentElement = getToggleTitleElement(block);
                } else {
                    contentElement = getEditableContentElement(block);
                }

                if (contentElement) {
                    contentHTML = contentElement.innerHTML;
                    contentText = contentElement.textContent;
                }

                if (blockType === 'li') {
                    if (listType !== currentListType) {
                        if (currentListType) {
                            const oldTag = currentListType === 'ol' ? 'ol' : 'ul';
                            htmlParts.push(`</${oldTag}>`);
                        }
                        const newTag = listType === 'ol' ? 'ol' : 'ul';
                        htmlParts.push(`<${newTag}>`);
                        currentListType = listType;
                    }
                    htmlParts.push(`<li>${contentHTML}</li>`);
                } else {
                    if (currentListType) {
                        const tag = currentListType === 'ol' ? 'ol' : 'ul';
                        htmlParts.push(`</${tag}>`);
                        currentListType = null;
                    }

                    if (blockType.startsWith('h')) {
                        htmlParts.push(`<${blockType}>${contentHTML}</${blockType}>`);
                    } else if (blockType === 'quote') {
                        htmlParts.push(`<blockquote><p>${contentHTML}</p></blockquote>`);
                    } else {
                        htmlParts.push(`<p>${contentHTML}</p>`);
                    }
                }
                textParts.push(contentText);
            }
        });

        if (currentListType) {
            const tag = currentListType === 'ol' ? 'ol' : 'ul';
            htmlParts.push(`</${tag}>`);
        }

        htmlToCopy = htmlParts.join('');
        textToCopy = textParts.join('\n\n');
    }

    if (htmlToCopy || textToCopy) {
        event.preventDefault();
        event.clipboardData.setData('text/html', htmlToCopy);
        event.clipboardData.setData('text/plain', textToCopy);
    }
}


function handleEditorAreaClick(e) {
    const target = e.target;

    const activeCommentEditPanel = target.closest('.comment-textarea-wrapper[data-editing-comment-id]');
    const activeReplyEditPanel = target.closest('.comment-textarea-wrapper[data-editing-reply-id]');

    if (activeCommentEditPanel || activeReplyEditPanel) {
        return;
    }

    const commentHighlightSpan = target.closest('.comment-highlight[data-comment-id]');
    if (commentHighlightSpan) {
        const commentId = commentHighlightSpan.dataset.commentId;
        if (commentId) {
            e.stopPropagation();
            e.preventDefault();
            hideActiveSuggestionPanel();
            handleHighlightClick(commentId);
            return;
        }
    }

    const suggestionHighlightSpan = target.closest('.suggestion-added[data-suggestion-id], .suggestion-deleted[data-suggestion-id]');
    if (suggestionHighlightSpan) {
        const suggestionId = suggestionHighlightSpan.dataset.suggestionId;
        if (suggestionId) {
            e.stopPropagation();
            e.preventDefault();
            hideActiveCommentPanel();
            handleSuggestionHighlightClick(suggestionId);
            return;
        }
    }

    if (isHandleContextMenuActive() && !target.closest('.handle-menu')) hideHandleContextMenu();
    if (document.getElementById('text-context-menu')?.style.display !== 'none' && !target.closest('.text-context-menu') && !target.closest('.color-menu')) hideTextContextMenu();
    if (document.getElementById('slash-command-menu')?.style.display !== 'none' && !target.closest('.slash-menu')) hideSlashMenu();
    if (document.getElementById('image-block-menu')?.style.display !== 'none' && !target.closest('.image-menu')) hideImageMenu();
    if (isLinkMenuVisible() && !target.closest('.link-menu')) hideLinkMenu();
    if (isLinkEditMenuVisible() && !target.closest('.link-edit-menu')) hideLinkEditMenu();
    if (document.getElementById('link-hover-menu')?.style.display !== 'none' && !target.closest('.link-hover-menu')) hideLinkHoverMenu(true);
    if (isReactionMenuVisible() && !target.closest('.reaction-menu') && !target.closest('.comment-action-button[data-action="react"]')) hideReactionMenu();
    if (document.getElementById('inbox-menu')?.style.display !== 'none' && !target.closest('.inbox-menu')) hideInboxMenu();
    if ((document.getElementById('comment-action-context-menu')?.style.display !== 'none' && !target.closest('#comment-action-context-menu')) ||
        (document.getElementById('reply-action-context-menu')?.style.display !== 'none' && !target.closest('#reply-action-context-menu'))) {
        if (!target.closest('.comment-action-button[data-action="more"]')) {
            hideCommentContextMenus();
        }
    }
    if (document.getElementById('suggestion-action-context-menu')?.style.display !== 'none' && !target.closest('#suggestion-action-context-menu')) {
        if (!target.closest('.suggestion-action-button[data-action="more"]')) {
            hideSuggestionActionContextMenu();
        }
    }


    const linkElement = target.closest('a');
    if (linkElement && editorArea.contains(linkElement)) {
        const linkEditMenu = document.getElementById('link-edit-menu');
        if (isLinkEditMenuVisible() && linkEditMenu?.dataset.targetLinkId === linkElement.dataset.internalId) {} else {
            hideLinkEditMenu();
        }
        e.preventDefault();
        e.stopPropagation();
        const href = linkElement.getAttribute('href');
        if (href) {
            if (href.startsWith(INTERNAL_LINK_PREFIX)) {
                const docIdString = href.substring(INTERNAL_LINK_PREFIX.length);
                const docId = parseInt(docIdString, 10);
                if (!isNaN(docId)) {
                    loadDocument(docId);
                } else {
                    alert(`Некорректная внутренняя ссылка: ${href}`);
                }
            } else {
                try {
                    window.open(href, '_blank', 'noopener,noreferrer');
                } catch (error) {
                    alert(`Не удалось открыть ссылку: ${href}`);
                }
            }
        }
        return;
    }

    const dragHandle = target.closest('.drag-handle');
    if (dragHandle) {
        e.preventDefault();
        e.stopPropagation();
        const blockElement = dragHandle.closest('.editor-block');
        if (blockElement) {
            if (isHandleContextMenuActive()) {
                hideHandleContextMenu();
            } else {
                hideTextContextMenu();
                hideImageMenu();
                hideSlashMenu();
                hideLinkMenu();
                hideLinkEditMenu();
                hideReactionMenu();
                hideCommentContextMenus();
                showHandleContextMenu(blockElement, e);
            }
        }
        return;
    }

    const clickedBlock = target.closest('.editor-block');
    if (clickedBlock && clickedBlock.dataset.blockType === 'image' && clickedBlock.classList.contains('image-placeholder-block')) {
        e.preventDefault();
        e.stopPropagation();
        hideTextContextMenu();
        hideHandleContextMenu();
        hideSlashMenu();
        hideLinkMenu();
        hideLinkEditMenu();
        hideReactionMenu();
        hideCommentContextMenus();
        showImageMenu(clickedBlock);
        return;
    }

    let blockElementForCheckbox = null;
    const clickedCheckboxSpan = target.closest('.block-checkbox');
    if (clickedCheckboxSpan) {
        const parentTodoBlock = clickedCheckboxSpan.closest('.editor-block[data-block-type="todo"]');
        if (parentTodoBlock) blockElementForCheckbox = parentTodoBlock;
    } else if (target.matches('.block-content')) {
        const parentTodoBlock = target.closest('.editor-block[data-block-type="todo"]');
        if (parentTodoBlock) {
            try {
                const blockRect = parentTodoBlock.getBoundingClientRect();
                const contentRect = target.getBoundingClientRect();
                const clickXRelative = e.clientX - contentRect.left;
                const checkboxClickZone = 30;
                if (clickXRelative < checkboxClickZone) {
                    blockElementForCheckbox = parentTodoBlock;
                }
            } catch (rectError) {}
        }
    }
    if (blockElementForCheckbox) {
        handleCheckboxClick(e);
        return;
    }

    const indicatorContainer = target.closest('.toggle-indicator-container');
    if (indicatorContainer) {
        const toggleBlock = indicatorContainer.closest('.editor-block[data-block-type="toggle"]');
        if (toggleBlock) {
            e.stopPropagation();
            handleToggleIndicatorClick(e);
            return;
        }
    }

    const isClickInsideAnyMenu = target.closest('.handle-menu, .text-context-menu, .color-menu, .image-menu, .link-menu, .link-edit-menu, .slash-menu, .link-hover-menu, .comment-action-context-menu, #reply-action-context-menu, .reaction-menu, #suggestion-action-context-menu');
    const isClickInsideCommentGroup = target.closest('.comment-group-wrapper');
    const isClickInsideSuggestionGroup = target.closest('.suggestion-thread-wrapper');

    if (!target.closest('.editor-block') && !isClickInsideAnyMenu && !isClickInsideCommentGroup && !isClickInsideSuggestionGroup) {
        hideTextContextMenu();
        hideHandleContextMenu();
        hideImageMenu();
        hideSlashMenu();
        hideLinkMenu();
        hideLinkEditMenu();
        hideReactionMenu();
        hideCommentContextMenus();
        hideSuggestionActionContextMenu();
    }
}

function handleEditorMouseDown(e) {
    const target = e.target;

    const activeCommentEditPanelTextarea = target.closest('.comment-textarea-wrapper[data-editing-comment-id] textarea.comment-textarea');
    const activeReplyEditPanelTextarea = target.closest('.comment-textarea-wrapper[data-editing-reply-id] textarea.comment-textarea');
    const activeCommentEditPanelButton = target.closest('.comment-textarea-wrapper[data-editing-comment-id] button.comment-send-button');
    const activeReplyEditPanelButton = target.closest('.comment-textarea-wrapper[data-editing-reply-id] button.comment-send-button');

    const activeSuggestionReplyTextarea = target.closest('.suggestion-reply-input-panel-wrapper textarea.suggestion-textarea');
    const activeSuggestionReplyButton = target.closest('.suggestion-reply-input-panel-wrapper button.suggestion-send-button');


    if (activeCommentEditPanelTextarea || activeReplyEditPanelTextarea || activeCommentEditPanelButton || activeReplyEditPanelButton || activeSuggestionReplyTextarea || activeSuggestionReplyButton) {
        return;
    }

    const isInsideActiveEditWrapper = target.closest('.comment-textarea-wrapper[data-editing-comment-id]') || target.closest('.comment-textarea-wrapper[data-editing-reply-id]');
    const isInsideActiveSuggestionReplyWrapper = target.closest('.suggestion-reply-input-panel-wrapper');


    if (!target.closest('.text-context-menu') && !target.closest('.color-menu') && !isInsideActiveEditWrapper && !isInsideActiveSuggestionReplyWrapper) hideTextContextMenu();
    if (!target.closest('.handle-menu') && !isInsideActiveEditWrapper && !isInsideActiveSuggestionReplyWrapper) hideHandleContextMenu();
    if (!target.closest('.image-menu') && !isInsideActiveEditWrapper && !isInsideActiveSuggestionReplyWrapper) hideImageMenu();
    if (!target.closest('.link-menu') && !isInsideActiveEditWrapper && !isInsideActiveSuggestionReplyWrapper) hideLinkMenu();
    if (!target.closest('.link-edit-menu') && !isInsideActiveEditWrapper && !isInsideActiveSuggestionReplyWrapper) hideLinkEditMenu();
    if (!target.closest('.slash-menu') && !isInsideActiveEditWrapper && !isInsideActiveSuggestionReplyWrapper) hideSlashMenu();
    if (!target.closest('.link-hover-menu') && !isInsideActiveEditWrapper && !isInsideActiveSuggestionReplyWrapper) hideLinkHoverMenu(true);
    if (!target.closest('.reaction-menu') && !target.closest('.comment-action-button[data-action="react"]') && !isInsideActiveEditWrapper && !isInsideActiveSuggestionReplyWrapper) hideReactionMenu();
    if ((!target.closest('#comment-action-context-menu') && !target.closest('#reply-action-context-menu')) && !target.closest('.comment-action-button[data-action="more"]') && !isInsideActiveEditWrapper && !isInsideActiveSuggestionReplyWrapper) {
        hideCommentContextMenus();
    }
    if ((!target.closest('#suggestion-action-context-menu')) && !target.closest('.suggestion-action-button[data-action="more"]') && !isInsideActiveEditWrapper && !isInsideActiveSuggestionReplyWrapper) {
        hideSuggestionActionContextMenu();
    }


    if (target.closest('.drag-handle')) {
        return;
    }

    const blockElement = getBlockElementUtil(target);

    if (blockElement && (e.metaKey || e.ctrlKey || e.shiftKey) && e.button === 0) {
        handleBlockCmdCtrlClick.call(blockElement, e);
        if (e.defaultPrevented) {
            return;
        }
    }

    startTextSelection(e);
}

function handleEditorAreaMouseOver(e) {
    const target = e.target;
    const linkElement = target.closest('a');
    if (linkElement && editorArea.contains(linkElement)) {
        if (isLinkEditMenuVisible() && document.getElementById('link-edit-menu')?.dataset.targetLinkId === linkElement.dataset.internalId) {
            return;
        }
        showLinkHoverMenu(linkElement);
    }
}

function handleEditorAreaMouseOut(e) {
    const target = e.target;
    const relatedTarget = e.relatedTarget;
    const linkElement = target.closest('a');
    if (linkElement && editorArea.contains(linkElement)) {
        const hoverMenu = document.getElementById('link-hover-menu');
        if ((!hoverMenu || !hoverMenu.contains(relatedTarget)) && !isLinkEditMenuVisible()) {
            hideLinkHoverMenu();
        }
    }
}

function handleEditorInput(e) {
    if (editorArea.classList.contains('is-initial-state')) {
        editorArea.classList.remove('is-initial-state');
    }

    const target = e.target;
    const editableElement = target.closest('[contenteditable="true"]');
    if (!editableElement) return;

    if (handleInlineMarkdown(e)) {
        debouncedSave();
        return;
    }

    const blockElement = editableElement.closest('.editor-block');
    if (blockElement) {
        if (blockElement.hasAttribute('data-placeholder-type')) {
            blockElement.removeAttribute('data-placeholder-type');
        }
        updatePlaceholderVisibility(blockElement);
    }

    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0 && selection.isCollapsed) {
        const anchorNode = selection.anchorNode;
        if (anchorNode) {
            const highlightSpan = anchorNode.nodeType === Node.ELEMENT_NODE ?
                (anchorNode.classList.contains('comment-highlight') ? anchorNode : anchorNode.closest('.comment-highlight[data-comment-id]')) :
                anchorNode.parentElement?.closest('.comment-highlight[data-comment-id]');

            if (highlightSpan && highlightSpan.dataset.commentId) {
                const commentId = highlightSpan.dataset.commentId;
                const commentData = getCommentById(commentId);

                if (commentData && typeof commentData.highlightedText === 'string') {
                    const newSpanText = highlightSpan.textContent || "";
                    const oldSpanTextFromState = commentData.highlightedText;

                    if (newSpanText.length === oldSpanTextFromState.length + 1) {
                        if (newSpanText.endsWith(oldSpanTextFromState) && newSpanText.charAt(0) !== oldSpanTextFromState.charAt(0) && selection.anchorOffset === 1) {
                            const prependedChar = newSpanText.charAt(0);
                            highlightSpan.textContent = oldSpanTextFromState;
                            const newTextNode = document.createTextNode(prependedChar);
                            highlightSpan.parentNode.insertBefore(newTextNode, highlightSpan);
                            const newRange = document.createRange();
                            newRange.setStart(newTextNode, newTextNode.length);
                            newRange.collapse(true);
                            selection.removeAllRanges();
                            selection.addRange(newRange);
                            highlightSpan.parentNode.normalize();
                            debouncedSave();
                            return;
                        } else if (newSpanText.startsWith(oldSpanTextFromState) && newSpanText.charAt(newSpanText.length - 1) !== oldSpanTextFromState.charAt(oldSpanTextFromState.length - 1) && selection.anchorOffset === (anchorNode === highlightSpan.firstChild ? newSpanText.length : highlightSpan.firstChild.textContent.length + newSpanText.length - oldSpanTextFromState.length)) {
                            const appendedChar = newSpanText.charAt(newSpanText.length - 1);
                            highlightSpan.textContent = oldSpanTextFromState;
                            const newTextNode = document.createTextNode(appendedChar);
                            highlightSpan.parentNode.insertBefore(newTextNode, highlightSpan.nextSibling);
                            const newRange = document.createRange();
                            newRange.setStart(newTextNode, newTextNode.length);
                            newRange.collapse(true);
                            selection.removeAllRanges();
                            selection.addRange(newRange);
                            highlightSpan.parentNode.normalize();
                            debouncedSave();
                            return;
                        }
                    }
                    if (newSpanText !== oldSpanTextFromState) {
                        updateCommentHighlightText(commentId, newSpanText);
                    }
                }
            }
        }
    }
    debouncedSave();
}

function handleEditorFocus(e) {
    handleBlockFocus(e);
}

function handleEditorBlur(e) {
    if (e.target.hasAttribute && e.target.hasAttribute('contenteditable') && editorArea?.contains(e.target)) {
        debouncedSave();
    } else {
        debouncedSave();
    }

    const relatedTarget = e.relatedTarget;
    if (!relatedTarget || !editorArea.contains(relatedTarget)) {
        const focusedBlock = editorArea.querySelector('.is-focused');
        if (focusedBlock) {
            focusedBlock.classList.remove('is-focused');
        }
    }
}

function handleEditorKeyDown(e) {
    handleBlockKeyDown(e);
}

function handleEditorPaste(e) {
    handlePaste(e);
}

function isCursorInHandleActivationZone(mouseX, mouseY, blockElement) {
    try {
        const rect = blockElement.getBoundingClientRect();
        if (!rect || rect.width === 0 || rect.height === 0) return false;
        if (mouseY < rect.top || mouseY > rect.bottom) return false;

        const zoneStart = rect.left - (rect.width / 2);
        const zoneEnd = rect.left + (rect.width / 2);

        return mouseX >= zoneStart && mouseX < zoneEnd;
    } catch (e) {
        return false;
    }
}

function updateHandleVisibility(event) {
    const isCurrentlyDragging = document.body.classList.contains('user-is-dragging');
    if (!editorArea || isCurrentlyDragging) {
        hideAllHandles();
        return;
    }
    const mouseX = event.clientX;
    const mouseY = event.clientY;
    let targetElement = document.elementFromPoint(mouseX, mouseY);

    const rightSidebarForCheck = document.querySelector('.right-sidebar-placeholder');
    if (!targetElement || !mainContent?.contains(targetElement) || (rightSidebarForCheck && rightSidebarForCheck.contains(targetElement) && !targetElement.closest('.comment-panels-wrapper, .suggestion-threads-wrapper'))) {
        hideAllHandles();
        return;
    }

    let bestMatchBlock = targetElement.closest('.editor-block');
    if (!bestMatchBlock) {
        const allBlocks = editorArea.querySelectorAll('.editor-block');
        let minDistance = Infinity;
        allBlocks.forEach(block => {
            try {
                const rect = block.getBoundingClientRect();
                if (!rect || rect.height === 0) return;
                const blockCenterY = rect.top + rect.height / 2;
                const distance = Math.abs(mouseY - blockCenterY);
                const isHorizontallyAligned = mouseX >= rect.left - 50 && mouseX <= rect.right + 50;
                if (isHorizontallyAligned && distance < minDistance) {
                    minDistance = distance;
                    bestMatchBlock = block;
                }
            } catch (e) {}
        });
    }

    let blockToShowHandleFor = bestMatchBlock;
    if (bestMatchBlock) {
        const parentWrapper = bestMatchBlock.parentElement;
        const isFirstInCallout = parentWrapper?.matches('.callout-content-wrapper') && bestMatchBlock === parentWrapper.firstElementChild;
        if (isFirstInCallout) {
            blockToShowHandleFor = null;
        }
    }
    const targetBlockId = blockToShowHandleFor?.dataset.blockId || null;

    if (currentlyHoveredBlockId !== targetBlockId) {
        if (currentlyHoveredBlockId) {
            const prevBlock = document.querySelector(`.editor-block[data-block-id="${currentlyHoveredBlockId}"]`);
            prevBlock?.classList.remove('handle-visible');
        }
        if (targetBlockId && blockToShowHandleFor && isCursorInHandleActivationZone(mouseX, mouseY, blockToShowHandleFor) && !isHandleContextMenuActive()) {
            blockToShowHandleFor.classList.add('handle-visible');
            currentlyHoveredBlockId = targetBlockId;
        } else {
            currentlyHoveredBlockId = null;
        }
    } else if (targetBlockId && blockToShowHandleFor) {
        if (!isCursorInHandleActivationZone(mouseX, mouseY, blockToShowHandleFor) || isHandleContextMenuActive()) {
            blockToShowHandleFor.classList.remove('handle-visible');
            currentlyHoveredBlockId = null;
        }
    }
}

function hideAllHandles() {
    if (currentlyHoveredBlockId) {
        const prevBlock = document.querySelector(`.editor-block[data-block-id="${currentlyHoveredBlockId}"]`);
        prevBlock?.classList.remove('handle-visible');
        currentlyHoveredBlockId = null;
    }
    if (editorArea) {
        editorArea.querySelectorAll('.editor-block.handle-visible').forEach(b => b.classList.remove('handle-visible'));
    }
}

export async function initializeEditor() {
    if (addNewDocButton) addNewDocButton.addEventListener('click', createNewDocument);

    if (currentDocTitleElement) {
        currentDocTitleElement.addEventListener('input', () => {
            debouncedUpdateTitle(currentDocTitleElement.innerText);
            if (currentDocTitleElement.hasAttribute('data-placeholder-type')) {
                currentDocTitleElement.removeAttribute('data-placeholder-type');
            }
        });
        currentDocTitleElement.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                currentDocTitleElement.blur();
                const firstBlock = editorArea?.querySelector(':scope > .editor-block:first-child');
                if (firstBlock) {
                    const firstEditable = getEditableContentElement(firstBlock) || getToggleTitleElement(firstBlock) || getCalloutPrimaryContentElement(firstBlock);
                    if (firstEditable) requestAnimationFrame(() => focusAtStart(firstEditable));
                }
            }
        });
        currentDocTitleElement.addEventListener('blur', () => {
            updateDocumentTitle(currentDocTitleElement.innerText);
        });
    }

    const commentsButton = document.getElementById('comments-button');
    const editorContainer = document.querySelector('.editor-container');

    if (commentsButton && editorContainer) {
        commentsButton.addEventListener('click', () => {
            finalizeCurrentSuggestion();
            editorContainer.classList.toggle('comment-sidebar-collapsed');
            const isNowOpen = !editorContainer.classList.contains('comment-sidebar-collapsed');
            commentsButton.classList.toggle('active', isNowOpen);

            if (isNowOpen) {
                renderRightSidebarContent();
            } else {
                clearCommentSidebar();
                clearSuggestionSidebar();
            }
        });
    }

    if (editorArea && mainContent) {
        editorArea.addEventListener('focus', handleEditorFocus, true);
        editorArea.addEventListener('blur', handleEditorBlur, true);
        editorArea.addEventListener('keydown', handleEditorKeyDown);
        editorArea.addEventListener('paste', handleEditorPaste);
        editorArea.addEventListener('click', handleEditorAreaClick);
        editorArea.addEventListener('mousedown', handleEditorMouseDown);
        editorArea.addEventListener('input', handleEditorInput);
        editorArea.addEventListener('mouseover', handleEditorAreaMouseOver);
        editorArea.addEventListener('mouseout', handleEditorAreaMouseOut);

        mainContent.addEventListener('mousemove', updateHandleVisibility);
        mainContent.addEventListener('mouseleave', hideAllHandles);
    }

    document.addEventListener('copy', (event) => {
        if (editorArea && editorArea.contains(document.activeElement)) {
            handleEditorCopy(event);
        }
    });

    const sidebar = document.getElementById('comment-sidebar');
    if (sidebar) {
        sidebar.addEventListener('click', (event) => {
            if (event.target.closest('.comment-action-button')) {
                const parentCommentOrReply = event.target.closest('.comment-panel, .comment-reply');
                if (parentCommentOrReply) {
                    handleCommentActionClick(event, parentCommentOrReply);
                }
            }
            if (event.target.closest('.suggestion-action-button')) {
                handleSuggestionActionClick(event);
            }
        });
    }

    const floatingContainer = getFloatingSuggestionsContainer();
    if (floatingContainer) {
        floatingContainer.addEventListener('click', (event) => {
            if (event.target.closest('.suggestion-action-button')) {
                handleSuggestionActionClick(event);
            }
        });
    }

    setupGlobalKeyboardListeners();
    initializeSelectionManager();
    initializeSlashMenu();
    initializeDragAndDrop();
    initializeHandleContextMenu();
    initializeImageMenu();
    initializeTextContextMenu();
    initializeColorMenu();
    initializeLinkMenu();
    initializeLinkHoverMenu();
    initializeLinkEditMenu();
    initializeComments();
    initializeCommentActionMenus();
    initializeReactionMenu();
    initializeSuggestionController();
    initializeSidebarControls();
    initializeTrashMenu();
    initializeInboxMenu();
    
    auth.onAuthStateChange(updateUIForAuthState);

    document.addEventListener('mousedown', (event) => {
        if (getSuggestEditMode()) {
            if (!event.target.closest('.editor-area, .suggestion-thread-wrapper, .text-context-menu, #suggestion-action-context-menu')) {
                finalizeCurrentSuggestion();
            }
        }

        const floatingCommentsContainer = document.getElementById('floating-comments-container');
        if (floatingCommentsContainer && !floatingCommentsContainer.contains(event.target) && !event.target.closest('.comment-highlight, .comment-indicator, .comment-action-context-menu')) {
            hideActiveCommentPanel();
        }
        
        const floatingSuggestionsContainer = document.getElementById('floating-suggestions-container');
        if (floatingSuggestionsContainer && !floatingSuggestionsContainer.contains(event.target) && !event.target.closest('.suggestion-added, .suggestion-deleted, .suggestion-indicator, #suggestion-action-context-menu')) {
            hideActiveSuggestionPanel();
        }
    });
}