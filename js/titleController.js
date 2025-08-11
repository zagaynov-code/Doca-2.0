import { currentDocTitleElement, docList } from './domElements.js';
import { getActiveDocId, getDocumentById, updateDocumentInState, setLastCursorXPosition } from './state.js';
import * as supabaseClient from './supabaseClient.js';
import { debounce } from './utils.js';

export async function updateDocumentTitle(newTitleText) {
    const currentId = getActiveDocId();
    if (currentId === null) return;

    const trimmedTitle = newTitleText.trim();
    const finalTitle = trimmedTitle === '' ? `Без названия ${currentId}` : trimmedTitle;

    const doc = getDocumentById(currentId);

    if (doc && doc.title !== finalTitle) {
        updateDocumentInState(currentId, { title: finalTitle });
        await supabaseClient.updateDocument(currentId, { title: finalTitle });

        if (docList) {
            const listItem = docList.querySelector(`.document-item[data-id='${currentId}']`);
            if (listItem) {
                const titleSpan = listItem.querySelector('.doc-title-text');
                if (titleSpan) {
                    titleSpan.textContent = finalTitle;
                }
            }
        }
    }

    if (currentDocTitleElement) {
        const isEmptyForPlaceholder = finalTitle === `Без названия ${currentId}` || finalTitle === '';
        const isVisuallyEmpty = currentDocTitleElement.innerText.trim() === '';

        if (isVisuallyEmpty && isEmptyForPlaceholder) {
            currentDocTitleElement.setAttribute('data-placeholder-active', 'true');
        } else {
            currentDocTitleElement.removeAttribute('data-placeholder-active');
        }
    }
}

export const debouncedUpdateTitle = debounce(updateDocumentTitle, 400);

export function displayDocumentTitle(docId) {
    if (!currentDocTitleElement) {
        console.error("TitleController: #current-doc-title element not found.");
        return;
    }

    const doc = getDocumentById(docId);

    if (doc) {
        currentDocTitleElement.innerText = doc.title;
        currentDocTitleElement.removeAttribute('data-placeholder-active');
        if (document.activeElement === currentDocTitleElement) {
            currentDocTitleElement.blur();
        }
         if (doc.title === '' || doc.title === `Без названия ${doc.id}`) {
              if (currentDocTitleElement.innerText.trim() === '') {
                    currentDocTitleElement.setAttribute('data-placeholder-active', 'true');
              }
         }

    } else {
        currentDocTitleElement.innerText = '';
        currentDocTitleElement.setAttribute('placeholder', 'Документ не выбран');
        currentDocTitleElement.setAttribute('data-placeholder-active', 'true');
    }

    setLastCursorXPosition(null);
}