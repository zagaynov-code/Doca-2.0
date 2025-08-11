import { createBlockElement } from './blockFactory.js';
import { saveDocumentContent } from './documentManager.js';
import { updateListAttributes } from './listManager.js';
import { updateQuoteConnectionsAround } from './quoteManager.js';
import { getEditableContentElement, getToggleTitleElement, getToggleChildrenWrapperElement, getCalloutPrimaryContentElement, updatePlaceholderVisibility } from './blockUtils.js';
import { focusAtStart, showTemporaryErrorHighlight } from './utils.js';
import { getSelectedBlockIds } from './state.js';
import { editorArea } from './domElements.js';
import { getBlockIdsInOrder, clearBlockSelection } from './selectionManager.js';

function focusAfterTrigger(blockElement) {
    if (!blockElement || !document.body.contains(blockElement)) return;

    let contentElement = getEditableContentElement(blockElement) || getToggleTitleElement(blockElement);
    if (contentElement && document.body.contains(contentElement)) {
        focusAtStart(contentElement);
    }
}


export function changeBlockType(blockElement, newType, listType = null, options = {}) {
    if (!blockElement || !blockElement.dataset?.blockId) { return null; }

    const currentId = blockElement.dataset.blockId;
    const currentType = blockElement.dataset.blockType;
    const wasInQuote = blockElement.hasAttribute('data-in-quote') || currentType === 'quote';
    const parentWrapper = blockElement.parentElement;
    const wasInToggleWrapper = parentWrapper?.classList.contains('toggle-children-wrapper');
    const currentBlockId = parseInt(currentId, 10);
    if (isNaN(currentBlockId)) { return null; }

    const isListOrDisallowedHeading = ['li', 'todo', 'h1', 'h2', 'h3'].includes(newType);
    const isContainerType = ['callout', 'toggle'].includes(newType);
    const isImageType = newType === 'image';

    if (wasInQuote && (isListOrDisallowedHeading || isContainerType || isImageType)) {
        showTemporaryErrorHighlight(blockElement);
        return null;
    }
    if (newType === 'toggle' && wasInToggleWrapper) {
        showTemporaryErrorHighlight(blockElement);
        return null;
    }
    if (isImageType && (parentWrapper?.classList.contains('callout-content-wrapper') || wasInToggleWrapper)) {
        showTemporaryErrorHighlight(blockElement);
        return null;
    }

    const currentListType = blockElement.dataset.listType;
    const currentIndent = parseInt(blockElement.dataset.indentLevel || '0', 10);
    const currentCheckedState = blockElement.dataset.checked;
    let currentHtml = options.html ?? '';
    let currentTitleHtml = '';
    let currentIsOpen = false;
    let currentSrc = null;
    let currentChildren = options.children || [];

    if (options.html === undefined) {
        if (currentType === 'callout') { const firstChildContent = getCalloutPrimaryContentElement(blockElement); if (firstChildContent) currentHtml = firstChildContent.innerHTML; }
        else if (currentType === 'toggle') { const titleEl = getToggleTitleElement(blockElement); if (titleEl) currentTitleHtml = titleEl.innerHTML; currentIsOpen = blockElement.dataset.isOpen === 'true'; currentHtml = ''; const childWrapper = getToggleChildrenWrapperElement(blockElement); if(childWrapper && childWrapper.children.length > 0 && options.children === undefined) { currentChildren = Array.from(childWrapper.children).map(child => getBlockDataRecursive(child)).filter(Boolean);}}
        else if (currentType === 'image') { currentSrc = blockElement.querySelector('img')?.src || blockElement.dataset.imageSrc || null; currentHtml = ''; }
        else { const contentElement = getEditableContentElement(blockElement); if (contentElement) currentHtml = contentElement.innerHTML; }
    }


    const isIndentChanging = (options.indentLevel !== undefined && options.indentLevel !== currentIndent);
    const isInQuoteChanging = (options.inQuote !== undefined && options.inQuote !== wasInQuote);
    const isCheckedChanging = (options.checked !== undefined && String(options.checked) !== currentCheckedState);
    const wasInsideContainer = wasInToggleWrapper || parentWrapper?.classList.contains('callout-content-wrapper');

    if (currentType === newType && (newType !== 'li' || currentListType === listType) && !isIndentChanging && !isInQuoteChanging && (newType !== 'todo' || !isCheckedChanging) && (newType !== 'toggle' || (options.isOpen === undefined || String(options.isOpen) === String(currentIsOpen))) && (newType !== 'image' || (options.src === undefined || options.src === currentSrc)) ) {
        const contentElement = getEditableContentElement(blockElement);
        if (contentElement && newType !== 'image' && document.activeElement !== contentElement && document.body.contains(blockElement)) {
            if (options.focus) focusAfterTrigger(blockElement);
        }
        return blockElement;
    }

    let newBlockElement = null;

    if ((currentType === 'callout' || currentType === 'toggle') && newType !== currentType) {
        if (isImageType) {
             showTemporaryErrorHighlight(blockElement);
             return null;
        }
        const sourceHtml = (currentType === 'toggle' ? currentTitleHtml : currentHtml);
        const replacementData = {
            id: currentBlockId,
            type: newType,
            html: options.html !== undefined ? options.html : sourceHtml,
            listType: (newType === 'li') ? (listType ?? options.listType ?? 'ul') : null,
            checked: (newType === 'todo') ? (options.checked ?? false) : undefined,
            indentLevel: options.indentLevel ?? 0,
            inQuote: options.inQuote ?? false,
            src: (newType === 'image') ? (options.src ?? null) : null,
        };
        if (!replacementData.listType) delete replacementData.listType;
        if (replacementData.checked === undefined) delete replacementData.checked;
        if (replacementData.indentLevel === 0 && !['li', 'todo'].includes(newType)) delete replacementData.indentLevel;
        if (!replacementData.inQuote) delete replacementData.inQuote;
        if (!replacementData.src) delete replacementData.src;

        try {
            newBlockElement = createBlockElement(replacementData);
            if (!newBlockElement) throw new Error("Failed to create replacement block.");
            if (!blockElement.parentNode) throw new Error("Old block has no parent node.");
            blockElement.parentNode.replaceChild(newBlockElement, blockElement);
            updateQuoteConnectionsAround(newBlockElement);
            updatePlaceholderVisibility(newBlockElement);
            if (!isImageType) {
                if (options.focus) focusAfterTrigger(newBlockElement);
            }
            saveDocumentContent(); updateListAttributes();
        } catch (error) { saveDocumentContent(); return null; }
        return newBlockElement;
    }

    if (isContainerType && currentType !== newType) {
        const sourceHtmlForContainer = (currentType === 'image' ? '' : currentHtml);
        const newBlockData = {
            id: currentBlockId,
            type: newType,
            children: options.children || [],
            isOpen: options.isOpen !== undefined ? options.isOpen : (newType === 'toggle' ? false : undefined),
        };
        if (newType === 'toggle') {
            newBlockData.titleHtml = options.titleHtml !== undefined ? options.titleHtml : sourceHtmlForContainer;
        } else {
            newBlockData.html = options.html !== undefined ? options.html : '';
            if (newBlockData.children.length === 0 && currentType !== 'toggle' && currentType !== 'callout' && !options.children) {
                newBlockData.children = [{ type: 'p', html: sourceHtmlForContainer }];
            }
        }

        try {
            newBlockElement = createBlockElement(newBlockData);
            if (!newBlockElement) throw new Error(`Failed to create ${newType} block.`);
            if (!blockElement.parentNode) throw new Error("Old block has no parent node.");
            blockElement.parentNode.replaceChild(newBlockElement, blockElement);
            updateQuoteConnectionsAround(newBlockElement);
            updatePlaceholderVisibility(newBlockElement);
            const childrenWrapper = (newType === 'toggle') ? getToggleChildrenWrapperElement(newBlockElement) : newBlockElement.querySelector('.callout-content-wrapper');
            childrenWrapper?.querySelectorAll(':scope > .editor-block').forEach(childBlock => {
                updatePlaceholderVisibility(childBlock);
                if(Array.isArray(newBlockData.children) && newBlockData.children.length > 0){
                    const childData = newBlockData.children.find(c => c.id === parseInt(childBlock.dataset.blockId));
                    if(childData && childData.type === 'toggle' && childData.isOpen !== undefined){
                        childBlock.setAttribute('data-is-open', String(childData.isOpen));
                    }
                    if(childData && childData.type === 'todo' && childData.checked !== undefined){
                        childBlock.setAttribute('data-checked', String(childData.checked));
                    }
                }
            });
            if (options.focus) focusAfterTrigger(newBlockElement);
            saveDocumentContent(); updateListAttributes();
        } catch (error) { saveDocumentContent(); return null; }
         return newBlockElement;
    }

    const newBlockData = {
        id: currentBlockId,
        type: newType,
        html: options.html !== undefined ? options.html : (isImageType ? '' : currentHtml),
        titleHtml: options.titleHtml !== undefined ? options.titleHtml : (newType === 'toggle' ? currentTitleHtml : ''),
        children: options.children || [],
        isOpen: options.isOpen !== undefined ? options.isOpen : (newType === 'toggle' ? currentIsOpen : undefined),
        src: options.src !== undefined ? options.src : (isImageType ? currentSrc : null),
    };

    newBlockData.listType = (newType === 'li') ? (listType ?? options.listType ?? currentListType ?? 'ul') : null;

    if (options.inQuote !== undefined) {
        newBlockData.inQuote = options.inQuote;
    } else if (newType === 'quote') {
        newBlockData.inQuote = true;
    } else if (wasInQuote && ['p', 'h1', 'h2', 'h3', 'image'].includes(newType)) {
        newBlockData.inQuote = false;
    } else {
        newBlockData.inQuote = wasInQuote;
    }

    if (options.indentLevel !== undefined) {
        newBlockData.indentLevel = Math.max(0, options.indentLevel);
    } else {
        if (!newBlockData.inQuote && !wasInsideContainer && ['p', 'li', 'todo'].includes(newType)) {
            newBlockData.indentLevel = currentIndent;
        } else {
            newBlockData.indentLevel = 0;
        }
    }

    if (newBlockData.inQuote && !['li', 'todo'].includes(newType)) { newBlockData.indentLevel = 0; }
    if (options.inQuote === false) { newBlockData.indentLevel = 0; }
    if (['h1','h2','h3','quote','callout','toggle', 'image'].includes(newType)) { newBlockData.indentLevel = 0; }


    if (newType === 'todo') {
        newBlockData.checked = options.checked !== undefined ? options.checked : (currentType === 'todo' ? (currentCheckedState === 'true') : false);
    }

    if (!newBlockData.listType) delete newBlockData.listType;
    if (!newBlockData.inQuote) delete newBlockData.inQuote;
    if (newBlockData.indentLevel === 0 && !['li', 'todo'].includes(newType)) delete newBlockData.indentLevel;
    if (newType !== 'todo') delete newBlockData.checked;
    if (newBlockData.children && newBlockData.children.length === 0 && (newType !== 'callout' && newType !== 'toggle')) {
        delete newBlockData.children;
    }
     if (newType !== 'toggle') {
        delete newBlockData.titleHtml;
        delete newBlockData.isOpen;
    }
    if (newType !== 'image') {
        delete newBlockData.src;
    }


    try {
        newBlockElement = createBlockElement(newBlockData);
        if (!newBlockElement) throw new Error("createBlockElement returned null during standard change.");
        if (blockElement.parentNode) {
            let currentRange = null; const selection = window.getSelection();
            if (selection && selection.rangeCount > 0 && selection.anchorNode && blockElement.contains(selection.anchorNode)) { try { currentRange = selection.getRangeAt(0).cloneRange(); } catch(e) {} }
            blockElement.parentNode.replaceChild(newBlockElement, blockElement);
            updateQuoteConnectionsAround(newBlockElement);
            updatePlaceholderVisibility(newBlockElement);

            if (!isImageType) {
                 if (options.focus) {
                    focusAfterTrigger(newBlockElement);
                 }
            }
        }
        saveDocumentContent(); updateListAttributes();
    } catch (error) { saveDocumentContent(); return null; }
    return newBlockElement;
}


export function handleFormatCommand(command, blockElement, value = null) {
     if (!blockElement || !blockElement.dataset || !blockElement.dataset.blockId) { return null; }
    const blockId = blockElement.dataset.blockId; const blockType = blockElement.dataset.blockType; const listType = blockElement.dataset.listType; const inQuote = blockElement.hasAttribute('data-in-quote') || blockType === 'quote'; const parentWrapper = blockElement.parentElement; const isInsideContainer = parentWrapper?.matches('.callout-content-wrapper, .toggle-children-wrapper');
    let blockTypeChanged = false; let listMayNeedUpdate = false; let requiresSave = false;
    let currentSelectionRange = null; const selection = window.getSelection();
    if (selection && selection.rangeCount > 0 && selection.anchorNode) { const contentElement = selection.anchorNode.parentElement?.closest('[contenteditable="true"]'); if (contentElement && blockElement.contains(contentElement)) { try { currentSelectionRange = selection.getRangeAt(0).cloneRange(); } catch(e){} } }

    let resultingElement = blockElement;

    switch (command) {
        case 'insertOrderedList': case 'insertUnorderedList': case 'toggleTodo': case 'formatQuote': case 'formatToggle': case 'formatCallout': case 'formatBlock': {
             if (inQuote && ['insertOrderedList', 'insertUnorderedList', 'toggleTodo', 'formatToggle', 'formatCallout'].includes(command)) { showTemporaryErrorHighlight(blockElement); return null; }
             if (inQuote && command === 'formatBlock' && value && ['h1', 'h2', 'h3'].includes(value.toLowerCase())) { showTemporaryErrorHighlight(blockElement); return null; }
             if (command === 'formatToggle' && parentWrapper?.classList.contains('toggle-children-wrapper')) { showTemporaryErrorHighlight(blockElement); return null; }

             let targetType = blockType; let targetListType = listType; let needsTypeChange = true;
             if (command === 'insertOrderedList' || command === 'insertUnorderedList' || command === 'toggleTodo') { targetType = (command === 'toggleTodo') ? 'todo' : 'li'; targetListType = (command === 'insertOrderedList') ? 'ol' : (command === 'insertUnorderedList' ? 'ul' : null); if (blockType === targetType && (targetType !== 'li' || listType === targetListType)) { targetType = 'p'; targetListType = null; } }
             else if (command === 'formatQuote') { targetType = (blockType === 'quote') ? 'p' : 'quote'; targetListType = null; }
             else if (command === 'formatToggle') { targetType = (blockType === 'toggle') ? 'p' : 'toggle'; targetListType = null; }
             else if (command === 'formatCallout') { targetType = (blockType === 'callout') ? 'p' : 'callout'; targetListType = null; }
             else if (command === 'formatBlock' && value && ['p', 'h1', 'h2', 'h3'].includes(value.toLowerCase())) { targetType = value.toLowerCase(); if (blockType === targetType) { targetType = 'p'; } targetListType = null; }
             else { needsTypeChange = false; }

             if (needsTypeChange) {
                  const currentIndent = parseInt(blockElement.dataset.indentLevel || '0', 10);
                  let indentLevelOption = (targetType === 'p' && !isInsideContainer) ? 0 : currentIndent;
                  if (['h1','h2','h3','quote','callout','toggle', 'image'].includes(targetType)) { indentLevelOption = 0; }
                  resultingElement = changeBlockType(blockElement, targetType, targetListType, { indentLevel: indentLevelOption, focus: true });
                  blockTypeChanged = true; listMayNeedUpdate = true;
             }
            break;
        }
        default: {
            blockTypeChanged = false; let contentElement = null; const activeEl = document.activeElement; if (activeEl?.hasAttribute('contenteditable') && blockElement.contains(activeEl)) { contentElement = activeEl.closest('.block-content[contenteditable="true"], .toggle-title[contenteditable="true"]'); } if (!contentElement && currentSelectionRange) { const ancestor = currentSelectionRange.commonAncestorContainer; if (ancestor) { contentElement = (ancestor.nodeType === Node.ELEMENT_NODE ? ancestor : ancestor.parentElement)?.closest('.block-content[contenteditable="true"], .toggle-title[contenteditable="true"]'); } } if (!contentElement) { break; } if (document.activeElement !== contentElement) { contentElement.focus(); if (currentSelectionRange && contentElement.contains(currentSelectionRange.commonAncestorContainer)) { try { selection.removeAllRanges(); selection.addRange(currentSelectionRange); } catch(e){} } } try { document.execCommand(command, false, value); requiresSave = true; } catch (err) {}
            resultingElement = blockElement;
            break;
        }
    }

    if (requiresSave || blockTypeChanged) { saveDocumentContent(); } if (listMayNeedUpdate) { updateListAttributes(); }
    return resultingElement;
}


export function resetToParagraph() {
    let blocksToReset = []; const currentSelection = getSelectedBlockIds(); let requiresSave = false; let requiresListUpdate = false; let firstBlockToFocusId = null; if (!editorArea) { return; }
    if (currentSelection.size > 0) { const orderedIds = getBlockIdsInOrder().filter(id => currentSelection.has(id)); orderedIds.forEach(id => { const block = editorArea.querySelector(`:scope > .editor-block[data-block-id="${id}"]`); if (block) blocksToReset.push(block); }); if (blocksToReset.length > 0) firstBlockToFocusId = blocksToReset[0].dataset.blockId; clearBlockSelection(); } else { const activeElement = document.activeElement; const focusedBlock = activeElement?.closest('.editor-block'); if (focusedBlock) { const parentCont = focusedBlock.parentElement?.closest('.editor-block[data-block-type="callout"], .editor-block[data-block-type="toggle"]'); if (parentCont) { blocksToReset = [parentCont]; firstBlockToFocusId = parentCont.dataset.blockId; } else { blocksToReset = [focusedBlock]; firstBlockToFocusId = focusedBlock.dataset.blockId; } } }
    if (blocksToReset.length === 0) return;
    blocksToReset.forEach(blockElement => { const currentType = blockElement.dataset.blockType; const currentInQuote = blockElement.hasAttribute('data-in-quote'); const currentIndent = parseInt(blockElement.dataset.indentLevel || '0', 10); const isContainer = ['callout', 'toggle'].includes(currentType); const isInContainerWrapper = !isContainer && blockElement.parentElement?.matches('.callout-content-wrapper, .toggle-children-wrapper'); let needsTypeReset = currentType !== 'p' || currentInQuote || (currentIndent > 0 && !isInContainerWrapper) || isContainer; if (needsTypeReset) { changeBlockType(blockElement, 'p', null, { indentLevel: 0, inQuote: false, focus: true }); requiresListUpdate = true; } else if (currentType === 'p' && !currentInQuote && currentIndent === 0) { const contentElement = getEditableContentElement(blockElement); if (contentElement) { const hadFocus = document.activeElement === contentElement; if (!hadFocus) contentElement.focus(); try { const range = document.createRange(); range.selectNodeContents(contentElement); const sel = window.getSelection(); sel?.removeAllRanges(); sel?.addRange(range); document.execCommand('removeFormat', false, null); sel?.collapseToStart(); requiresSave = true; if (!hadFocus && contentElement.blur) contentElement.blur(); } catch(e){ if (!hadFocus && contentElement.blur) contentElement.blur(); } } } });
    if (firstBlockToFocusId && editorArea) { requestAnimationFrame(() => { const firstResetBlock = document.querySelector(`.editor-block[data-block-id="${firstBlockToFocusId}"]`); if (firstResetBlock) { let firstContent = getEditableContentElement(firstResetBlock) || getToggleTitleElement(firstResetBlock) || getCalloutPrimaryContentElement(firstResetBlock); if (firstContent && document.body.contains(firstContent) && firstResetBlock.dataset.blockType !== 'image') { focusAtStart(firstContent); } else { if (firstResetBlock.focus && firstResetBlock.dataset.blockType !== 'image') firstResetBlock.focus(); } } }); }
    if (requiresSave) saveDocumentContent(); if (requiresListUpdate) updateListAttributes();
}

function getBlockDataRecursive(blockElement) {
    const blockId = parseInt(blockElement?.dataset.blockId, 10);
    if (!blockElement || isNaN(blockId)) { return null; }

    const blockType = blockElement.dataset.blockType || 'p';
    const blockData = { type: blockType };

    blockData.indentLevel = parseInt(blockElement.dataset.indentLevel || '0', 10);
    blockData.inQuote = blockElement.hasAttribute('data-in-quote');

    if (blockType === 'callout') {
        const wrapper = blockElement.querySelector(':scope > .callout-content-wrapper');
        blockData.children = wrapper ? Array.from(wrapper.children).map(child => getBlockDataRecursive(child)).filter(Boolean) : [];
    } else if (blockType === 'toggle') {
        const titleElement = getToggleTitleElement(blockElement);
        const wrapper = getToggleChildrenWrapperElement(blockElement);
        blockData.titleHtml = titleElement ? titleElement.innerHTML : '';
        blockData.isOpen = blockElement.dataset.isOpen === 'true';
        blockData.children = wrapper ? Array.from(wrapper.children).map(child => getBlockDataRecursive(child)).filter(Boolean) : [];
    } else {
        const contentEl = getEditableContentElement(blockElement);
        blockData.html = contentEl ? contentEl.innerHTML : '';
        if (blockType === 'li') { blockData.listType = blockElement.dataset.listType || 'ul'; }
        if (blockType === 'todo') { blockData.checked = blockElement.dataset.checked === 'true'; }
        if (blockType === 'image') { blockData.src = blockElement.dataset.imageSrc || blockElement.querySelector('img')?.src || null;}
    }

    Object.keys(blockData).forEach(key => {
        if (blockData[key] === null || blockData[key] === undefined || blockData[key] === false) {
             if (key !== 'checked' && key !== 'isOpen' && key !== 'inQuote') delete blockData[key];
        }
        if (key === 'indentLevel' && blockData[key] === 0 && !['li', 'todo'].includes(blockData.type)) { delete blockData[key]; }
    });
    return blockData;
}