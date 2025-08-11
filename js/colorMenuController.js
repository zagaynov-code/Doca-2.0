import { editorArea } from './domElements.js';
import { debouncedSave } from './documentManager.js';
import { hideTextContextMenu, updateButtonStates as updateTextMenuButtonStates, showTooltip, hideTooltip } from './textContextMenuController.js';
import { setLastUsedColor } from './state.js';
import { applyStyleToRange, removeStyleFromRange, normalizeBlocks } from './utils.js';

let colorMenuElement = null;
let isVisible = false;
let savedSelectionRange = null;
let startMarkerId = null;
let endMarkerId = null;
let affectedBlocks = new Set();
let recentColors = [];
const MAX_RECENT_COLORS = 10;
let clickOutsideListenerAdded = false;
let tooltipShowTimeoutId = null;

function normalizeColor(colorStr) {
    if (!colorStr || typeof colorStr !== 'string') return null;
    const lowerColor = colorStr.toLowerCase().trim();

    if (lowerColor === 'transparent' || lowerColor.startsWith('rgba(') && lowerColor.endsWith(', 0)')) return 'transparent';
    if (lowerColor === 'inherit') return 'inherit';

    const temp = document.createElement('div');
    temp.style.color = '#111';
    temp.style.color = lowerColor;
    temp.style.display = 'none';
    document.body.appendChild(temp);
    let computedColor = null;
    try {
        computedColor = window.getComputedStyle(temp).color;
    } catch(e) {
        console.error("Error getting computed style for color normalization:", e);
    }
    document.body.removeChild(temp);

    if (!computedColor || computedColor === 'rgba(0, 0, 0, 0)') {
        if (lowerColor === 'transparent' || (lowerColor.startsWith('rgba(') && lowerColor.endsWith(', 0)'))) {
             return 'transparent';
        }
        return null;
    }

    return computedColor;
}

const defaultTextColors = [
    { label: 'По умолчанию', value: 'inherit', textColor: 'inherit', borderColor: '#333333', isDefault: true },
    { label: 'Серый', value: '#787775', textColor: '#787775', borderColor: '#E5E4E1' },
    { label: 'Коричневый', value: '#936F57', textColor: '#936F57', borderColor: '#EBE0D8' },
    { label: 'Оранжевый', value: '#C47B2D', textColor: '#C47B2D', borderColor: '#F1DECD' },
    { label: 'Желтый', value: '#BE9342', textColor: '#BE9342', borderColor: '#F3E6BF' },
    { label: 'Зеленый', value: '#5C7F64', textColor: '#5C7F64', borderColor: '#E1EADE' },
    { label: 'Синий', value: '#507DA6', textColor: '#507DA6', borderColor: '#DAE6F1' },
    { label: 'Фиолетовый', value: '#866DAC', textColor: '#866DAC', borderColor: '#E5DFEE' },
    { label: 'Розовый', value: '#AB5C88', textColor: '#AB5C88', borderColor: '#F2E1EA' },
    { label: 'Красный', value: '#BB5D4C', textColor: '#BB5D4C', borderColor: '#F4E0DA' },
];
const defaultHighlightColors = [
    { label: 'Без выделения', value: 'transparent', fillColor: '#ffffff', borderColor: '#333333', isDefault: true },
    { label: 'Серый', value: '#F8F8F7', fillColor: '#F8F8F7', borderColor: '#DFDEDA' },
    { label: 'Коричневый', value: '#F3EFEE', fillColor: '#F3EFEE', borderColor: '#E3D6CD' },
    { label: 'Оранжевый', value: '#F7EDDF', fillColor: '#F7EDDF', borderColor: '#EBD1B6' },
    { label: 'Желтый', value: '#F9F3DE', fillColor: '#F9F3DE', borderColor: '#EFDFAB' },
    { label: 'Зеленый', value: '#EFF3ED', fillColor: '#EFF3ED', borderColor: '#D5E1D1' },
    { label: 'Синий', value: '#EBF3F8', fillColor: '#EBF3F8', borderColor: '#CBDDEC' },
    { label: 'Фиолетовый', value: '#F7F4FC', fillColor: '#F7F4FC', borderColor: '#DFD7EC' },
    { label: 'Розовый', value: '#F9F2F6', fillColor: '#F9F2F6', borderColor: '#EED8E3' },
    { label: 'Красный', value: '#F8ECEC', fillColor: '#F8ECEC', borderColor: '#F0D5CF' },
];

function createMenuDOM() {
    if (colorMenuElement) return;
    colorMenuElement = document.createElement('div');
    colorMenuElement.id = 'color-select-menu';
    colorMenuElement.className = 'color-menu';
    colorMenuElement.style.display = 'none';
    colorMenuElement.style.position = 'absolute';
    colorMenuElement.style.zIndex = '1080';
    const recentSection = document.createElement('div'); recentSection.className = 'color-menu-section recent-colors-section';
    const recentTitle = document.createElement('div'); recentTitle.className = 'color-menu-title'; recentTitle.textContent = 'Недавние';
    const recentSwatches = document.createElement('div'); recentSwatches.className = 'color-swatch-container recent-swatches';
    recentSection.appendChild(recentTitle); recentSection.appendChild(recentSwatches);
    const textSection = document.createElement('div'); textSection.className = 'color-menu-section';
    const textTitle = document.createElement('div'); textTitle.className = 'color-menu-title'; textTitle.textContent = 'Цвет текста';
    const textSwatches = document.createElement('div'); textSwatches.className = 'color-swatch-container';
    defaultTextColors.forEach(colorInfo => { textSwatches.appendChild(createSwatchElement(colorInfo, 'text')); });
    textSection.appendChild(textTitle); textSection.appendChild(textSwatches);
    const highlightSection = document.createElement('div'); highlightSection.className = 'color-menu-section';
    const highlightTitle = document.createElement('div'); highlightTitle.className = 'color-menu-title'; highlightTitle.textContent = 'Цвет маркера';
    const highlightSwatches = document.createElement('div'); highlightSwatches.className = 'color-swatch-container';
    defaultHighlightColors.forEach(colorInfo => { highlightSwatches.appendChild(createSwatchElement(colorInfo, 'highlight')); });
    highlightSection.appendChild(highlightTitle); highlightSection.appendChild(highlightSwatches);
    colorMenuElement.appendChild(recentSection); colorMenuElement.appendChild(textSection); colorMenuElement.appendChild(highlightSection);
    document.body.appendChild(colorMenuElement);
    colorMenuElement.addEventListener('click', handleColorSwatchClick);
    colorMenuElement.addEventListener('mousedown', (e) => e.stopPropagation());
    loadRecentColors();
}

function createSwatchElement(colorInfo, type) {
    const swatch = document.createElement('button');
    swatch.className = 'color-swatch';
    swatch.dataset.color = colorInfo.value;
    swatch.dataset.type = type;
    swatch.innerHTML = '';
    if (type === 'text') {
        swatch.classList.add('color-swatch-text');
        const textSpan = document.createElement('span');
        textSpan.textContent = 'А';
        textSpan.style.color = colorInfo.textColor === 'inherit' ? 'var(--primary-text-color, #333)' : colorInfo.textColor;
        swatch.style.borderColor = colorInfo.borderColor;
        swatch.style.backgroundColor = '#ffffff';
        swatch.appendChild(textSpan);
    } else {
        swatch.classList.add('color-swatch-highlight');
        if (colorInfo.isDefault || colorInfo.value === 'transparent') {
            swatch.style.backgroundColor = '#ffffff';
            swatch.style.borderColor = colorInfo.borderColor;
        } else {
            swatch.style.backgroundColor = colorInfo.fillColor;
            swatch.style.borderColor = colorInfo.borderColor;
        }
    }

    swatch.addEventListener('mouseover', (e) => {
        clearTimeout(tooltipShowTimeoutId);
        tooltipShowTimeoutId = setTimeout(() => {
            showTooltip(e.currentTarget, { text: colorInfo.label, position: 'top' });
        }, 700);
    });
    swatch.addEventListener('mouseout', () => {
        clearTimeout(tooltipShowTimeoutId);
        hideTooltip();
    });

    return swatch;
}

function positionMenu(anchorButton) {
    if (!isVisible || !colorMenuElement || !anchorButton) return;
    const anchorRect = anchorButton.getBoundingClientRect();
    const menuRect = colorMenuElement.getBoundingClientRect();
    let top = anchorRect.bottom + window.scrollY + 4;
    let left = anchorRect.left + window.scrollX;
    const viewportWidth = window.innerWidth; const viewportHeight = window.innerHeight;
    if (left < 10) { left = 10; } else if (left + menuRect.width > viewportWidth - 10) { left = viewportWidth - menuRect.width - 10; }
    if (top + menuRect.height > window.scrollY + viewportHeight - 10) { top = anchorRect.top + window.scrollY - menuRect.height - 4; }
    if (top < window.scrollY + 10) { top = window.scrollY + 10; }
    colorMenuElement.style.top = `${top}px`; colorMenuElement.style.left = `${left}px`;
}

function removeMarkers() {
    const startNode = startMarkerId ? document.getElementById(startMarkerId) : null;
    const endNode = endMarkerId ? document.getElementById(endMarkerId) : null;
    if (startNode) startNode.remove();
    if (endNode) endNode.remove();
    startMarkerId = null;
    endMarkerId = null;
}

export function hideColorMenu() {
    if (!isVisible || !colorMenuElement) return;
    hideTooltip();
    colorMenuElement.style.display = 'none';
    isVisible = false;
    savedSelectionRange = null;
    removeMarkers();
    affectedBlocks.clear();
    if (clickOutsideListenerAdded) {
        document.removeEventListener('mousedown', handleClickOutsideColorMenu, true);
        clickOutsideListenerAdded = false;
    }
}

function handleColorSwatchClick(event) {
    event.preventDefault();
    event.stopPropagation();

    const swatch = event.target.closest('.color-swatch');
    if (!swatch) return;
    const colorValue = swatch.dataset.color;
    const type = swatch.dataset.type;
    if (!colorValue || !type) return;

    let rangeBetweenMarkers = null;
    const startNode = startMarkerId ? document.getElementById(startMarkerId) : null;
    const endNode = endMarkerId ? document.getElementById(endMarkerId) : null;
    let rangeToRestoreAfterRAF = null;

    if (startNode && endNode && startNode.parentNode && endNode.parentNode) {
        try {
            rangeBetweenMarkers = document.createRange();
            rangeBetweenMarkers.setStartAfter(startNode);
            rangeBetweenMarkers.setEndBefore(endNode);
            rangeToRestoreAfterRAF = rangeBetweenMarkers.cloneRange();
        } catch (e) {
            rangeBetweenMarkers = null;
        }
    } else {
        if (savedSelectionRange && document.body.contains(savedSelectionRange.startContainer) && document.body.contains(savedSelectionRange.endContainer)) {
            rangeBetweenMarkers = savedSelectionRange.cloneRange();
            rangeToRestoreAfterRAF = rangeBetweenMarkers.cloneRange();
        }
    }

    if (!rangeBetweenMarkers || rangeBetweenMarkers.collapsed) {
        return;
    }

    let styleProperty = '';
    let styleValueToApply = null;
    let isReset = false;

    if (type === 'text') {
        styleProperty = 'color';
        if (colorValue !== 'inherit') { styleValueToApply = colorValue; }
        else { isReset = true; }
    } else if (type === 'highlight') {
        styleProperty = 'backgroundColor';
        if (colorValue !== 'transparent') { styleValueToApply = colorValue; }
        else { isReset = true; }
    } else {
        hideColorMenu();
        return;
    }

    let styleAppliedSuccessfully = false;
    affectedBlocks.clear();

    try {
        if (isReset) {
            affectedBlocks = removeStyleFromRange(rangeBetweenMarkers, styleProperty);
        } else if (styleValueToApply) {
            affectedBlocks = applyStyleToRange(rangeBetweenMarkers, styleProperty, styleValueToApply);
        }
        styleAppliedSuccessfully = true;

        const currentStartMarkerId = startMarkerId;
        const currentEndMarkerId = endMarkerId;
        const blocksToNormalize = new Set(affectedBlocks);

        requestAnimationFrame(() => {
            const rafStartNode = currentStartMarkerId ? document.getElementById(currentStartMarkerId) : null;
            const rafEndNode = currentEndMarkerId ? document.getElementById(currentEndMarkerId) : null;
            let newRange = null;

            try {
                if (rafStartNode && rafEndNode && rafStartNode.parentNode && rafEndNode.parentNode) {
                    newRange = document.createRange();
                    try {
                        const startFocusableParent = rafStartNode.parentElement?.closest('[contenteditable="true"]');
                        if (startFocusableParent && document.activeElement !== startFocusableParent) {
                            startFocusableParent.focus({ preventScroll: true });
                        }

                        newRange.setStartAfter(rafStartNode);
                        newRange.setEndBefore(rafEndNode);

                        const selection = window.getSelection();
                        if (!selection) return;
                        selection.removeAllRanges();
                        selection.addRange(newRange);

                        const textMenu = document.getElementById('text-context-menu');
                        if (textMenu && textMenu.style.display !== 'none') {
                             if (window.textContextMenuController && window.textContextMenuController.currentSelectionRange !== undefined) {
                                 if (typeof window.textContextMenuController.updateCurrentSelectionRange === 'function') {
                                     window.textContextMenuController.updateCurrentSelectionRange(newRange.cloneRange());
                                 } else {
                                     window.textContextMenuController.currentSelectionRange = newRange.cloneRange();
                                 }
                             } else {
                                 savedSelectionRange = newRange.cloneRange();
                             }
                        } else {
                             savedSelectionRange = newRange.cloneRange();
                        }

                        if (blocksToNormalize.size > 0) {
                            normalizeBlocks(blocksToNormalize);
                        }

                        if (textMenu && textMenu.style.display !== 'none') {
                            updateTextMenuButtonStates(textMenu);
                        }

                    } catch (rangeError) {
                        savedSelectionRange = null;
                        hideColorMenu();
                    }
                } else {
                     if (savedSelectionRange && document.body.contains(savedSelectionRange.startContainer)) {
                         const selection = window.getSelection();
                         if (selection) {
                             selection.removeAllRanges();
                             selection.addRange(savedSelectionRange);
                         }
                     }
                }
            } catch (restoreError) {
            } finally {
                removeMarkers();
            }
        });

    } catch (error) {
        alert(`Не удалось применить стиль: ${error.message}`);
        styleAppliedSuccessfully = false;
        removeMarkers();
        hideColorMenu();
    }

    if (styleAppliedSuccessfully) {
        debouncedSave();
        if (!isReset) {
            addRecentColor(colorValue, type);
            setLastUsedColor(colorValue, type);
        }
    }
}

function addRecentColor(color, type) {
    let colorInfoToAdd = null;
    const palette = (type === 'text') ? defaultTextColors : defaultHighlightColors;
    const foundInPalette = palette.find(item => item.value === color);
    if (foundInPalette) { colorInfoToAdd = { ...foundInPalette, color: foundInPalette.value, type: type }; }
    else { colorInfoToAdd = { value: color, color: color, type: type, label: color }; }
    recentColors = recentColors.filter(item => !(item.color === colorInfoToAdd.color && item.type === type));
    recentColors.unshift(colorInfoToAdd);
    if (recentColors.length > MAX_RECENT_COLORS) { recentColors.length = MAX_RECENT_COLORS; }
    saveRecentColors();
    populateRecentColors();
}

function populateRecentColors() {
    if (!colorMenuElement) return;
    const recentSwatchesContainer = colorMenuElement.querySelector('.color-swatch-container.recent-swatches');
    const recentSection = colorMenuElement.querySelector('.color-menu-section.recent-colors-section');
    if (!recentSwatchesContainer || !recentSection) return;
    recentSwatchesContainer.innerHTML = '';
    if (recentColors.length > 0) {
        recentSection.style.display = '';
        recentColors.forEach(item => { recentSwatchesContainer.appendChild(createSwatchElement(item, item.type)); });
    } else {
        recentSection.style.display = 'none';
    }
}

function loadRecentColors() {
    const storedColors = localStorage.getItem('editorRecentColors');
    if (storedColors) {
        try {
            recentColors = JSON.parse(storedColors);
            if (!Array.isArray(recentColors)) recentColors = [];
            recentColors = recentColors.filter(item => item && typeof item.color === 'string' && typeof item.type === 'string');
            recentColors.length = Math.min(recentColors.length, MAX_RECENT_COLORS);
        } catch (e) { console.error("Failed to parse recent colors from localStorage", e); recentColors = []; }
    } else { recentColors = []; }
    if(colorMenuElement) { populateRecentColors(); }
}

function saveRecentColors() {
    try { localStorage.setItem('editorRecentColors', JSON.stringify(recentColors)); }
    catch (e) { console.error("Failed to save recent colors to localStorage", e); }
}

function handleClickOutsideColorMenu(event) {
    if (isVisible && colorMenuElement && !colorMenuElement.contains(event.target)) {
        const anchorButton = document.querySelector('.text-context-menu-button[data-action="highlight"]');
        if (!anchorButton || !anchorButton.contains(event.target)) {
            hideColorMenu();
        }
    }
}

export function initializeColorMenu() {
    createMenuDOM();
}

export function showColorMenu(anchorButton, selectionRange, currentStartMarkerId = null, currentEndMarkerId = null) {
    if (!anchorButton) {
        return;
    }
    if (!colorMenuElement) createMenuDOM();

    startMarkerId = currentStartMarkerId;
    endMarkerId = currentEndMarkerId;

    try {
         savedSelectionRange = selectionRange ? selectionRange.cloneRange() : null;
    } catch (e) {
         savedSelectionRange = null;
    }

    populateRecentColors();
    colorMenuElement.style.display = 'block';
    isVisible = true;
    positionMenu(anchorButton);

    requestAnimationFrame(() => {
        if (!clickOutsideListenerAdded) {
            document.addEventListener('mousedown', handleClickOutsideColorMenu, true);
            clickOutsideListenerAdded = true;
        }
    });
}

export const hideColorMenuExport = hideColorMenu;