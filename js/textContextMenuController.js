import { editorArea } from './domElements.js';
import { debouncedSave } from './documentManager.js';
import { debounce } from './utils.js';
import { showColorMenu, hideColorMenuExport as hideColorMenu } from './colorMenuController.js';
import { showMenu as showLinkMenu, isLinkMenuVisible, hideMenu as hideLinkMenu } from './linkMenuController.js';
import { isLinkEditMenuVisible, hideMenu as hideLinkEditMenu } from './linkEditMenuController.js';
import {
    toggleClassForRange,
    isRangeAllClass,
    toggleTagForRange,
    isRangeAllTag,
    normalizeBlocks,
    isRangeAllStyle,
    applyStyleToRange,
    removeStyleFromRange,
    applyTagToRange,
    removeClassFromRange,
    removeTagFromRange,
    getSelectedHtml as getSelectedHtmlUtil
} from './utils.js';
import { startCommenting } from './commentController.js';
import { getSuggestEditMode, getSuggestionById, getDocumentById, updateDocumentInState } from './state.js';
import * as supabaseClient from './supabaseClient.js';
import { toggleSuggestEditMode, recordSuggestion } from './suggestions/suggestionManager.js';
import { getEditableContentElement } from './blockUtils.js';

let menuElement = null;
let tooltipElement = null;
let isVisible = false;
let currentSelectionRange = null;
let potentialMouseSelection = false;
let mouseDownCoords = { x: 0, y: 0 };
let clickOutsideListenerAdded = false;
let escKeyListenerAdded = false;
let selectionChangeListenerActive = true;
let currentTooltipTarget = null;
let tooltipShowTimeoutId = null;

const MIN_DRAG_DISTANCE = 5;
const SELECTION_CHECK_DELAY_MS = 10;
const SELECTION_CHANGE_DEBOUNCE_MS = 200;
const MARKER_ID_PREFIX = 'sel-marker-';
const TOOLTIP_OFFSET_Y = -8;
const TOOLTIP_SHOW_DELAY = 700;

const NEW_HIGHLIGHT_ICON_SVG_CONTENT = `
<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" class="text-context-menu-icon-svg">
<path d="M3 21H21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
<path d="M19 18L15.6247 9.15847C14.0574 5.05282 13.2737 3 12 3C10.7263 3 9.94261 5.05282 8.37527 9.15847L5 18" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
<path d="M8 11H16" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
</svg>
`;

const CHEVRON_DOWN_SVG_CONTENT = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 6" class="text-context-menu-arrow-svg">
  <path d="M1 1 L4 4 L7 1"
        fill="none"
        stroke="var(--secondary-text-color, #555)"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"/>
</svg>
`;

const menuItems = [
    { action: 'bold',          label: 'Жирный',        shortcut: 'Cmd+B',       iconHtml: '<img src="Icons/Bold.svg" alt="Жирный">',        tag: 'b', formatName: 'Жирный' },
    { action: 'italic',        label: 'Курсивный',     shortcut: 'Cmd+I',       iconHtml: '<img src="Icons/Italic.svg" alt="Курсив">',       tag: 'i', formatName: 'Курсив' },
    { action: 'underline',     label: 'Подчеркнутый',  shortcut: 'Cmd+U',       iconHtml: '<img src="Icons/Underline.svg" alt="Подчеркнутый">', tag: 'u', formatName: 'Подчеркнутый' },
    { action: 'strikethrough', label: 'Зачеркнутый',   shortcut: 'Cmd+Shift+S', iconHtml: '<img src="Icons/Strikethrough.svg" alt="Зачеркнутый">', tag: 's', formatName: 'Зачеркнутый' },
    { action: 'code',          label: 'Код',           shortcut: 'Cmd+E',       iconHtml: '<img src="Icons/Code.svg" alt="Код">',           className: 'inline-code', formatName: 'Код' },
    { action: 'createLink',    label: 'Вставить ссылку', shortcut: 'Cmd+K',     iconHtml: '<img src="Icons/Link.svg" alt="Ссылка">',        hasSubmenu: true, formatName: 'Ссылка' },
    { action: 'highlight',     label: 'Выделить цветом', shortcut: 'Cmd+Shift+H', iconHtml: NEW_HIGHLIGHT_ICON_SVG_CONTENT, hasSubmenu: true, formatName: 'Выделение' },
    { action: 'comment',       label: 'Комментировать', shortcut: null,         iconHtml: '<img src="Icons/Comment.svg" alt="Комментировать">', isCommentAction: true },
    { action: 'suggestEdit',   label: 'Предложить правки', shortcut: null,    iconHtml: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><g id="Suggest"><path id="Vector 22" d="M10.6965 13.5607L8.57354 13.9853C8.53856 13.9923 8.50771 13.9614 8.51471 13.9265L8.9393 11.8035C8.97884 11.6058 9.07723 11.4247 9.22155 11.2839L13.7715 6.84488C13.9674 6.65372 14.2807 6.65566 14.4742 6.84922L15.6508 8.02578C15.8443 8.21934 15.8463 8.53256 15.6551 8.7285L11.2161 13.2784C11.0753 13.4228 10.8942 13.5212 10.6965 13.5607Z" stroke="currentColor" stroke-width="1.5"/><path id="Rectangle 71" d="M10 2.75H14C15.9068 2.75 17.2614 2.7515 18.2891 2.88965C19.1694 3.00801 19.7236 3.21684 20.1318 3.55078L20.2979 3.70215C20.7211 4.12536 20.9751 4.70485 21.1104 5.71094C21.2485 6.73859 21.25 8.09324 21.25 10V11C21.25 12.9068 21.2485 14.2614 21.1104 15.2891C20.992 16.1694 20.7832 16.7236 20.4492 17.1318L20.2979 17.2979C19.8746 17.7211 19.2952 17.9751 18.2891 18.1104C17.2614 18.2485 15.9068 18.25 14 18.25H8.38477C7.81755 18.25 7.39195 18.2452 6.99414 18.3271L6.8252 18.3682C6.48889 18.4613 6.18294 18.6217 5.81641 18.8369L5.42676 19.0693L4.64355 19.5391C3.95033 19.955 3.50244 20.2212 3.16699 20.3604C3.00414 20.4279 2.91853 20.4431 2.87988 20.4453C2.86183 20.4107 2.83146 20.3291 2.80566 20.1553C2.75238 19.7961 2.75 19.2761 2.75 18.4678V10C2.75 8.09324 2.7515 6.73859 2.88965 5.71094C3.00801 4.83057 3.21684 4.27639 3.55078 3.86816L3.70215 3.70215C4.12536 3.27894 4.70485 3.02491 5.71094 2.88965C6.73859 2.7515 8.09324 2.75 10 2.75Z" stroke="currentColor" stroke-width="1.5"/></g></svg>', isSuggestEditAction: true }
];

export function showTooltip(buttonElement, options = {}) {
    if (!tooltipElement || !buttonElement) return;
    let tooltipText = '';
    let position = 'top';
    let shortcutTextContent = '';
    if (typeof options === 'string') {
        tooltipText = options;
    } else {
        tooltipText = options.text || '';
        position = options.position || 'top';
        if (options.shortcut) {
            shortcutTextContent = options.shortcut.replace('Cmd', '⌘');
        }
    }
    if (!tooltipText) {
        const action = buttonElement.dataset.action;
        const itemData = menuItems.find(item => item.action === action);
        if (itemData && itemData.label) {
            tooltipText = itemData.label;
            if (itemData.shortcut) {
                shortcutTextContent = itemData.shortcut.replace('Cmd', '⌘');
            }
        }
    }
    if (tooltipText) {
        tooltipElement.innerHTML = '';
        const textNode = document.createTextNode(tooltipText);
        tooltipElement.appendChild(textNode);
        if (shortcutTextContent) {
            const br = document.createElement('br');
            const shortcutSpan = document.createElement('span');
            shortcutSpan.className = 'tooltip-shortcut';
            shortcutSpan.textContent = shortcutTextContent;
            tooltipElement.appendChild(br);
            tooltipElement.appendChild(shortcutSpan);
        }
        const anchorRect = buttonElement.getBoundingClientRect();
        tooltipElement.style.display = 'block';
        const tooltipRect = tooltipElement.getBoundingClientRect();
        let top, left;
        switch (position) {
            case 'top':
                top = anchorRect.top + window.scrollY - tooltipRect.height + TOOLTIP_OFFSET_Y;
                left = anchorRect.left + window.scrollX + (anchorRect.width / 2) - (tooltipRect.width / 2);
                break;
            case 'right':
                top = anchorRect.top + window.scrollY + (anchorRect.height / 2) - (tooltipRect.height / 2);
                left = anchorRect.right + window.scrollX + 8;
                break;
            case 'bottom':
                top = anchorRect.bottom + window.scrollY - TOOLTIP_OFFSET_Y + 8;
                left = anchorRect.left + window.scrollX + (anchorRect.width / 2) - (tooltipRect.width / 2);
                break;
            case 'left':
                top = anchorRect.top + window.scrollY + (anchorRect.height / 2) - (tooltipRect.height / 2);
                left = anchorRect.left + window.scrollX - tooltipRect.width - 8;
                break;
            default:
                top = anchorRect.top + window.scrollY - tooltipRect.height + TOOLTIP_OFFSET_Y;
                left = anchorRect.left + window.scrollX + (anchorRect.width / 2) - (tooltipRect.width / 2);
                break;
        }
        if (left < 5) left = 5;
        if (left + tooltipRect.width > window.innerWidth - 5) left = window.innerWidth - tooltipRect.width - 5;
        if (top < window.scrollY + 5) {
             top = anchorRect.bottom + window.scrollY + 8;
             if (top + tooltipRect.height > window.innerHeight + window.scrollY - 5) {
                 top = window.scrollY + 5;
             }
        }
        if (top + tooltipRect.height > window.innerHeight + window.scrollY - 5 && position !== 'top') {
             top = anchorRect.top + window.scrollY - tooltipRect.height + TOOLTIP_OFFSET_Y;
             if (top < window.scrollY + 5) top = window.scrollY + 5;
        }
        if(options.overridePosition) {
            top = options.overridePosition.top ?? top;
            left = options.overridePosition.left ?? left;
        }
        tooltipElement.style.top = `${top}px`;
        tooltipElement.style.left = `${left}px`;
        tooltipElement.classList.add('visible');
    } else {
        hideTooltip();
    }
}

export function hideTooltip() {
    clearTimeout(tooltipShowTimeoutId);
    if (tooltipElement) {
        tooltipElement.classList.remove('visible');
        setTimeout(() => {
            if (tooltipElement && !tooltipElement.classList.contains('visible')) {
                 tooltipElement.style.display = 'none';
            }
        }, 150);
    }
}


function createMenuDOM() {
    if (!menuElement) {
        menuElement = document.createElement('div');
        menuElement.id = 'text-context-menu';
        menuElement.className = 'text-context-menu';
        menuElement.style.display = 'none';
        menuElement.style.position = 'absolute';
        menuElement.style.zIndex = '1070';

        menuItems.forEach(item => {
            const button = document.createElement('button');
            button.className = 'text-context-menu-button';
            button.dataset.action = item.action;

            if (item.iconHtml) {
                button.innerHTML = item.iconHtml;
            } else {
                button.textContent = item.label || '?';
            }

            if (item.hasSubmenu) {
                const arrowSpan = document.createElement('span');
                arrowSpan.className = 'text-context-menu-arrow';
                arrowSpan.innerHTML = CHEVRON_DOWN_SVG_CONTENT;
                button.appendChild(arrowSpan);
            }

            menuElement.appendChild(button);

            if (item.action === 'code' || item.action === 'highlight' || item.action === 'comment') {
                const separator = document.createElement('div');
                separator.className = 'text-context-menu-separator';
                menuElement.appendChild(separator);
            }
        });

        document.body.appendChild(menuElement);
        menuElement.addEventListener('mousedown', (e) => e.stopPropagation());
        menuElement.addEventListener('click', handleMenuClick);
        menuElement.addEventListener('mouseover', handleButtonMouseOver);
        menuElement.addEventListener('mouseout', handleButtonMouseOut);
    }
    if (!tooltipElement) {
        tooltipElement = document.createElement('div');
        tooltipElement.id = 'custom-tooltip';
        tooltipElement.className = 'custom-tooltip';
        tooltipElement.style.display = 'none';
        tooltipElement.style.position = 'absolute';
        tooltipElement.style.zIndex = '1090';
        tooltipElement.setAttribute('role', 'tooltip');
        document.body.appendChild(tooltipElement);
    }
}

function positionMenu() {
    if (!isVisible || !menuElement || !currentSelectionRange) return;
    const rangeRect = currentSelectionRange.getBoundingClientRect();
    const menuRect = menuElement.getBoundingClientRect();

    if (rangeRect.width === 0 && rangeRect.height === 0 && rangeRect.top === 0) {
        hideMenu();
        return;
    }

    let top = rangeRect.top + window.scrollY - menuRect.height - 8;
    let left = rangeRect.left + window.scrollX + (rangeRect.width / 2) - (menuRect.width / 2);

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    if (left < 10) { left = 10; }
    else if (left + menuRect.width > viewportWidth - 10) {
        left = viewportWidth - menuRect.width - 10;
    }
    if (top < window.scrollY + 10 || rangeRect.top < 0) {
        top = rangeRect.bottom + window.scrollY + 8;
    }
    if (top + menuRect.height > window.scrollY + viewportHeight - 10) {
        top = window.scrollY + viewportHeight - menuRect.height - 10;
    }

    menuElement.style.top = `${top}px`;
    menuElement.style.left = `${left}px`;
}

function rangesAreEqual(range1, range2) {
    if (!range1 || !range2) return range1 === range2;
    return (
        range1.startContainer === range2.startContainer &&
        range1.startOffset === range2.startOffset &&
        range1.endContainer === range2.endContainer &&
        range1.endOffset === range2.endOffset
    );
}

function isDefaultColor(colorValue, type) {
    if (colorValue === null || colorValue === '' || colorValue === 'inherit') return true;
    const lowerColor = String(colorValue).toLowerCase();
    if (lowerColor.startsWith('rgba(') && lowerColor.endsWith(', 0)')) return true;
    if (lowerColor === 'transparent') return true;

    if (type === 'text') {
        const defaultEditorColor = getComputedStyle(editorArea).color.toLowerCase();
        return lowerColor === 'rgb(0, 0, 0)' || lowerColor === '#000000' || lowerColor === 'black' || lowerColor === defaultEditorColor || lowerColor === 'rgb(51, 51, 51)';
    } else {
        const defaultEditorBg = getComputedStyle(editorArea).backgroundColor.toLowerCase();
        const defaultButtonBg = 'rgb(255, 255, 255)';
        return lowerColor === defaultButtonBg || lowerColor === '#ffffff' || lowerColor === 'white' || lowerColor === defaultEditorBg;
    }
}

export function updateButtonStates(textMenuEl) {
    if (!textMenuEl || !isVisible || !currentSelectionRange) {
        return;
    }

    menuItems.forEach(item => {
        const button = textMenuEl.querySelector(`button[data-action="${item.action}"]`);
        if (!button) return;

        button.classList.remove('active');
        button.style.backgroundColor = '';
        button.style.color = '';

        try {
            let checkResult = false;
            if (item.tag) {
                checkResult = isRangeAllTag(currentSelectionRange, item.tag);
                if (checkResult) {
                    button.classList.add('active');
                }
            }
            else if (item.className) {
                checkResult = isRangeAllClass(currentSelectionRange, item.className);
                if (checkResult) {
                    button.classList.add('active');
                }
            }
            else if (item.action === 'createLink') {
                const selection = window.getSelection();
                if(selection && selection.rangeCount > 0){
                    const node = selection.anchorNode;
                    let linkElement = null;
                    if (node) {
                        linkElement = node.nodeType === Node.ELEMENT_NODE ? node.closest('a') : node.parentElement?.closest('a');
                    }
                    if (linkElement && currentSelectionRange.intersectsNode(linkElement)) {
                        button.classList.add('active');
                    }
                }
            }
            else if (item.action === 'highlight') {
                const iconSvg = button.querySelector('svg.text-context-menu-icon-svg');
                if (iconSvg) {
                    let textColor = null, highlightColor = null;
                    try {
                        textColor = document.queryCommandValue('foreColor');
                        highlightColor = document.queryCommandValue('hiliteColor');
                        if (isDefaultColor(highlightColor, 'highlight')){
                            highlightColor = document.queryCommandValue('backColor');
                        }
                    } catch (e) {}

                    const isTextDefault = isDefaultColor(textColor, 'text');
                    const isHighlightDefault = isDefaultColor(highlightColor, 'highlight');

                    iconSvg.style.stroke = 'currentColor';
                    iconSvg.style.fill = 'none';
                    if (iconSvg.firstElementChild && iconSvg.firstElementChild.tagName === 'G') {
                        Array.from(iconSvg.firstElementChild.children).forEach(path => {
                            path.style.stroke = 'currentColor';
                        });
                    }

                    button.style.color = '';
                    button.style.backgroundColor = '';
                    button.classList.remove('active');

                    if (!isHighlightDefault) {
                        button.style.backgroundColor = highlightColor;
                         if (iconSvg.firstElementChild && iconSvg.firstElementChild.tagName === 'G') {
                             Array.from(iconSvg.firstElementChild.children).forEach(path => {
                                 path.style.stroke = 'var(--primary-text-color)';
                             });
                         } else {
                            iconSvg.style.stroke = 'var(--primary-text-color)';
                         }
                    }
                    if (!isTextDefault) {
                         if (iconSvg.firstElementChild && iconSvg.firstElementChild.tagName === 'G') {
                             Array.from(iconSvg.firstElementChild.children).forEach(path => {
                                 path.style.stroke = textColor;
                             });
                         } else {
                            iconSvg.style.stroke = textColor;
                         }
                    }
                    if (!isTextDefault || !isHighlightDefault) {
                        button.classList.add('active');
                    }
                }
            } else if (item.isSuggestEditAction) {
                if (getSuggestEditMode()) {
                    button.classList.add('active');
                } else {
                    button.classList.remove('active');
                }
            }
        } catch (e) {}
    });
}

function showMenuInternal() {
    if (!menuElement) createMenuDOM();
    if (!currentSelectionRange) {
        hideMenu();
        return;
    }

    updateButtonStates(menuElement);

    menuElement.style.display = 'flex';
    isVisible = true;
    positionMenu();

    if (!clickOutsideListenerAdded) {
        document.addEventListener('mousedown', handleClickOutside, true);
        clickOutsideListenerAdded = true;
    }
    if (!escKeyListenerAdded) {
        document.addEventListener('keydown', handleKeyDown, true);
        escKeyListenerAdded = true;
    }
}

export function hideMenu() {
    if (!isVisible) return;

    hideColorMenu();
    hideTooltip();

    if (menuElement) {
        menuElement.style.display = 'none';
    }
    isVisible = false;
    currentSelectionRange = null;

    if (clickOutsideListenerAdded) {
        document.removeEventListener('mousedown', handleClickOutside, true);
        clickOutsideListenerAdded = false;
    }
    if (escKeyListenerAdded) {
        document.removeEventListener('keydown', handleKeyDown, true);
        escKeyListenerAdded = false;
    }
    potentialMouseSelection = false;
}

function checkSelectionAndShowMenu() {
    const selection = window.getSelection();
    let isValidSelection = false;
    let newRange = null;

    if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);
        const container = range.commonAncestorContainer;
        if (editorArea.contains(container) && selection.toString().length > 0) {
            isValidSelection = true;
            try {
                newRange = range.cloneRange();
            } catch (e) {
                isValidSelection = false;
            }
        }
    }

    if (isValidSelection && newRange) {
        let contentEditableParent = null;
        if (newRange.commonAncestorContainer.nodeType === Node.ELEMENT_NODE &&
            (newRange.commonAncestorContainer.matches('.block-content[contenteditable="true"], .toggle-title[contenteditable="true"]'))) {
            contentEditableParent = newRange.commonAncestorContainer;
        } else if (newRange.commonAncestorContainer.parentElement) {
            contentEditableParent = newRange.commonAncestorContainer.parentElement.closest('.block-content[contenteditable="true"], .toggle-title[contenteditable="true"]');
        }

        if (contentEditableParent) {
            const rangeCoversAllContentInParent = () => {
                const tempRange = document.createRange();
                tempRange.selectNodeContents(contentEditableParent);
                const startsMatch = newRange.compareBoundaryPoints(Range.START_TO_START, tempRange) === 0;
                const endsMatch = newRange.compareBoundaryPoints(Range.END_TO_END, tempRange) === 0;
                return startsMatch && endsMatch;
            };
            if (rangeCoversAllContentInParent()) {
                hideMenu();
                return;
            }
        }

        if (!currentSelectionRange || !rangesAreEqual(currentSelectionRange, newRange) || !isVisible) {
            currentSelectionRange = newRange;
            showMenuInternal();
        } else {
            updateButtonStates(menuElement);
            positionMenu();
        }
    } else {
        if (isVisible) {
            hideMenu();
        }
    }
}

const debouncedHandleSelectionChange = debounce(() => {
    handleSelectionChange();
}, SELECTION_CHANGE_DEBOUNCE_MS);

function handleSelectionChange() {
    if (!selectionChangeListenerActive || potentialMouseSelection) {
        return;
    }
    if (isLinkMenuVisible() || isLinkEditMenuVisible()) {
         return;
    }
    checkSelectionAndShowMenu();
}


function getSelectedHtml(range) {
    if (!range || range.collapsed) {
        return "";
    }
    const fragment = range.cloneContents();
    const div = document.createElement('div');
    div.appendChild(fragment);
    return div.innerHTML;
}

async function handleMenuClick(event) {
    const button = event.target.closest('button.text-context-menu-button');
    if (!button) return;
    const action = button.dataset.action;
    if (!action) return;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const initialRange = selection.getRangeAt(0).cloneRange();

    const menuItemData = menuItems.find(item => item.action === action);
    const isSuggestActive = getSuggestEditMode();
    const parentSuggestionSpan = (initialRange.commonAncestorContainer.nodeType === Node.ELEMENT_NODE)
        ? initialRange.commonAncestorContainer.closest('span.suggestion-added')
        : initialRange.commonAncestorContainer.parentElement.closest('span.suggestion-added');

    if (isSuggestActive && parentSuggestionSpan && (menuItemData.tag || menuItemData.className)) {
        event.preventDefault();
        const suggestionId = parentSuggestionSpan.dataset.suggestionId;
        const suggestion = getSuggestionById(suggestionId);
        const doc = getDocumentById(suggestion.docId);
        if (!suggestion || !doc) return;

        selection.removeAllRanges();
        selection.addRange(initialRange);

        const commandMap = { 'b': 'bold', 'i': 'italic', 'u': 'underline', 's': 'strikethrough' };
        if (menuItemData.tag && commandMap[menuItemData.tag]) {
            document.execCommand(commandMap[menuItemData.tag], false, null);
        } else if (menuItemData.className) {
            toggleClassForRange(initialRange, menuItemData.className);
        }

        const newSuggestedHtml = parentSuggestionSpan.innerHTML;
        const updatedSuggestions = doc.suggestions.map(s => s.id === suggestionId ? { ...s, suggestedText: newSuggestedHtml } : s);

        const success = await supabaseClient.updateDocument(doc.id, { suggestions: updatedSuggestions });
        if (success) {
            updateDocumentInState(doc.id, { suggestions: updatedSuggestions });
            normalizeBlocks(new Set([parentSuggestionSpan.closest('.editor-block')]));
        }

        selection.removeAllRanges();
        selection.addRange(initialRange);
        updateButtonStates(menuElement);
        return;
    }

    let startMarkerId = null;
    let endMarkerId = null;
    let affectedBlocks = new Set();
    let rangeToUseForApply = null;
    let disableListener = true;

    if (action === 'createLink' || action === 'highlight' || action === 'comment' || action === 'suggestEdit') {
        disableListener = false;
        if (initialRange && !initialRange.collapsed) {
            rangeToUseForApply = initialRange.cloneRange();
        } else {
             hideMenu();
             return;
        }
    } else {
        if (!initialRange.collapsed) {
            try {
                const timestamp = Date.now();
                startMarkerId = `${MARKER_ID_PREFIX}start-${timestamp}-${Math.random().toString(36).substring(2, 7)}`;
                endMarkerId = `${MARKER_ID_PREFIX}end-${timestamp}-${Math.random().toString(36).substring(2, 7)}`;
                const startMarker = document.createElement('span');
                startMarker.id = startMarkerId; startMarker.style.display = 'none'; startMarker.textContent = '\ufeff';
                const endMarker = document.createElement('span');
                endMarker.id = endMarkerId; endMarker.style.display = 'none'; endMarker.textContent = '\ufeff';

                const rangeForMarkers = initialRange.cloneRange();
                rangeForMarkers.collapse(false);
                rangeForMarkers.insertNode(endMarker);
                rangeForMarkers.setStart(initialRange.startContainer, initialRange.startOffset);
                rangeForMarkers.collapse(true);
                rangeForMarkers.insertNode(startMarker);

                rangeToUseForApply = document.createRange();
                rangeToUseForApply.setStartAfter(startMarker);
                rangeToUseForApply.setEndBefore(endMarker);
            } catch (e) {
                if(startMarkerId) document.getElementById(startMarkerId)?.remove();
                if(endMarkerId) document.getElementById(endMarkerId)?.remove();
                startMarkerId = null; endMarkerId = null; rangeToUseForApply = null;
                hideMenu();
                return;
            }
        }
    }

    if (!rangeToUseForApply && disableListener && action !== 'suggestEdit') {
        hideMenu();
        return;
    }

    if (disableListener && selectionChangeListenerActive) {
        document.removeEventListener('selectionchange', debouncedHandleSelectionChange);
        selectionChangeListenerActive = false;
    }

    try {
        const container = rangeToUseForApply?.commonAncestorContainer;
        const blockElement = container ? (container.nodeType === Node.ELEMENT_NODE ? container.closest('.editor-block') : container.parentElement?.closest('.editor-block')) : null;
        const blockId = blockElement?.dataset.blockId;

        if (menuItemData && (menuItemData.tag || menuItemData.className) && rangeToUseForApply) {
            if (isSuggestActive && blockId) {
                event.preventDefault();
                const originalHtml = getSelectedHtmlUtil(rangeToUseForApply);
                
                const isAlreadyFormatted = menuItemData.tag
                    ? isRangeAllTag(rangeToUseForApply, menuItemData.tag)
                    : isRangeAllClass(rangeToUseForApply, menuItemData.className);

                const tempDiv = document.createElement('div');
                tempDiv.appendChild(rangeToUseForApply.cloneContents());
                
                const tempRange = document.createRange();
                tempRange.selectNodeContents(tempDiv);
                
                if (isAlreadyFormatted) {
                    if (menuItemData.tag) removeTagFromRange(tempRange, menuItemData.tag);
                    if (menuItemData.className) removeClassFromRange(tempRange, menuItemData.className);
                } else {
                    if (menuItemData.tag) applyTagToRange(tempRange, menuItemData.tag);
                    if (menuItemData.className) applyClassToRange(tempRange, menuItemData.className);
                }
                
                const newHtml = tempDiv.innerHTML;
                
                if (originalHtml !== newHtml) {
                    recordSuggestion(blockId, originalHtml, newHtml, rangeToUseForApply, {
                        type: 'format',
                        action: isAlreadyFormatted ? 'removeFormat' : 'addFormat',
                        formatName: menuItemData.formatName
                    });
                }
            } else {
                if (menuItemData.tag) {
                   affectedBlocks = toggleTagForRange(rangeToUseForApply, menuItemData.tag);
                } else if (menuItemData.className) {
                   affectedBlocks = toggleClassForRange(rangeToUseForApply, menuItemData.className);
                }
            }
        } else {
            switch (action) {
                case 'createLink':
                    if (initialRange instanceof Range && !initialRange.collapsed) {
                        showLinkMenu(button, initialRange.cloneRange());
                    } else {
                        hideMenu();
                    }
                    return;
                case 'highlight':
                    showColorMenu(button, initialRange, startMarkerId, endMarkerId);
                    return;
                case 'comment':
                    if (rangeToUseForApply instanceof Range && !rangeToUseForApply.collapsed) {
                        startCommenting(rangeToUseForApply.cloneRange());
                        hideMenu();
                    } else {
                        hideMenu();
                    }
                    return;
                case 'suggestEdit':
                    toggleSuggestEditMode();
                    updateButtonStates(menuElement);
                    return;
                default:
                    if (disableListener && !selectionChangeListenerActive) {
                        document.addEventListener('selectionchange', debouncedHandleSelectionChange);
                        selectionChangeListenerActive = true;
                    }
                    return;
            }
        }
    } finally {
        const isHandledBySubmenu = (action === 'highlight' || action === 'createLink');
        const isSpecialAction = (action === 'comment' || action === 'suggestEdit');

        if (startMarkerId && endMarkerId && !isHandledBySubmenu && !isSpecialAction) {
            requestAnimationFrame(() => {
                let newRange = null;
                const rafStartNodeInitial = document.getElementById(startMarkerId);
                const rafEndNodeInitial = document.getElementById(endMarkerId);
                try {
                    if (affectedBlocks.size > 0) {
                        normalizeBlocks(affectedBlocks);
                    }
                    const finalStartNode = document.getElementById(startMarkerId);
                    const finalEndNode = document.getElementById(endMarkerId);
                    if (finalStartNode && finalStartNode.parentNode && finalEndNode && finalEndNode.parentNode) {
                        const startFocusableParent = finalStartNode.parentElement?.closest('[contenteditable="true"]');
                        if (startFocusableParent && document.activeElement !== startFocusableParent) {
                            startFocusableParent.focus({ preventScroll: true });
                        }
                        newRange = document.createRange();
                        newRange.setStartAfter(finalStartNode);
                        newRange.setEndBefore(finalEndNode);
                        const selectionToRestore = window.getSelection();
                        if (selectionToRestore) {
                            selectionToRestore.removeAllRanges();
                            selectionToRestore.addRange(newRange);
                        }
                        currentSelectionRange = newRange.cloneRange();
                    } else {
                        currentSelectionRange = null;
                        if(isVisible) hideMenu();
                    }
                } catch (e) {
                    currentSelectionRange = null;
                    if(isVisible) hideMenu();
                } finally {
                    if (rafStartNodeInitial) rafStartNodeInitial.remove();
                    if (rafEndNodeInitial) rafEndNodeInitial.remove();
                    if (isVisible && menuElement && currentSelectionRange) {
                        updateButtonStates(menuElement);
                        positionMenu();
                    } else if (isVisible && menuElement && !currentSelectionRange) {
                        hideMenu();
                    }
                    if (disableListener && !selectionChangeListenerActive) {
                        document.addEventListener('selectionchange', debouncedHandleSelectionChange);
                        selectionChangeListenerActive = true;
                    }
                }
            });
        } else if (!isHandledBySubmenu && !isSpecialAction) {
             if (disableListener && !selectionChangeListenerActive) {
                 document.addEventListener('selectionchange', debouncedHandleSelectionChange);
                 selectionChangeListenerActive = true;
             }
        }
    }

    if (affectedBlocks.size > 0 && !getSuggestEditMode()) {
        debouncedSave();
    }
}


function handleButtonMouseOver(event) {
    const button = event.target.closest('.text-context-menu-button');
    if (button) {
        clearTimeout(tooltipShowTimeoutId);
        tooltipShowTimeoutId = setTimeout(() => {
            if (button.matches(':hover')) {
                showTooltip(button);
                currentTooltipTarget = button;
            }
        }, TOOLTIP_SHOW_DELAY);
    }
}

function handleButtonMouseOut(event) {
    clearTimeout(tooltipShowTimeoutId);
    const button = event.target.closest('.text-context-menu-button');
    if (button && !button.contains(event.relatedTarget)) {
        hideTooltip();
        currentTooltipTarget = null;
    } else if (!button) {
        hideTooltip();
        currentTooltipTarget = null;
    }
}

function handleEditorMouseDown(event) {
    if (menuElement && menuElement.contains(event.target)) return;
    if (tooltipElement && tooltipElement.contains(event.target)) return;
    if (event.button !== 0) return;

    mouseDownCoords = { x: event.clientX, y: event.clientY };
    potentialMouseSelection = true;

    document.addEventListener('mouseup', handleEditorMouseUp, { once: true, capture: true });
}

function handleEditorMouseUp(event) {
    if (!potentialMouseSelection) return;

    const mouseUpCoords = { x: event.clientX, y: event.clientY };
    potentialMouseSelection = false;

    const deltaX = mouseUpCoords.x - mouseDownCoords.x;
    const deltaY = mouseUpCoords.y - mouseDownCoords.y;
    const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

    if (distance < MIN_DRAG_DISTANCE) {
        setTimeout(() => {
            checkSelectionAndShowMenu();
        }, SELECTION_CHECK_DELAY_MS);
        return;
    }
    setTimeout(() => {
        const colorMenu = document.getElementById('color-select-menu');
        if (isLinkMenuVisible() || isLinkEditMenuVisible()) return;
        if (colorMenu && colorMenu.style.display !== 'none') return;

        if (selectionChangeListenerActive &&
            (!menuElement || !menuElement.contains(event.target)) )
        {
            checkSelectionAndShowMenu();
        }
    }, SELECTION_CHECK_DELAY_MS);
}

function handleClickOutside(event) {
    const colorMenu = document.getElementById('color-select-menu');
    const linkMenu = document.getElementById('link-input-menu');
    const linkEditMenu = document.getElementById('link-edit-menu');

    const clickedOnMenuTrigger = event.target.closest('.text-context-menu-button[data-action="highlight"], .text-context-menu-button[data-action="createLink"], .text-context-menu-button[data-action="comment"], .text-context-menu-button[data-action="suggestEdit"]');

    if (clickedOnMenuTrigger) return;

    if (isVisible && menuElement && !menuElement.contains(event.target)
        && (!colorMenu || !colorMenu.contains(event.target))
        && (!linkMenu || !linkMenu.contains(event.target))
        && (!linkEditMenu || !linkEditMenu.contains(event.target))
        )
    {
        if (!editorArea.contains(event.target)) {
            hideMenu();
        }
    }
    if (!editorArea.contains(event.target)) {
        potentialMouseSelection = false;
    }
}

function handleKeyDown(event) {
    if (isVisible && event.key === 'Escape') {
        if (isLinkMenuVisible() || isLinkEditMenuVisible()) return;

        event.preventDefault();
        event.stopPropagation();
        hideMenu();
    }
}

export function initializeTextContextMenu() {
    createMenuDOM();
    editorArea.addEventListener('mousedown', handleEditorMouseDown, true);

    if (selectionChangeListenerActive) {
        document.addEventListener('selectionchange', debouncedHandleSelectionChange);
    } else {
         selectionChangeListenerActive = true;
         document.addEventListener('selectionchange', debouncedHandleSelectionChange);
    }
}

export const hideTextContextMenu = hideMenu;
export { currentSelectionRange };