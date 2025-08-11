import { createBlockElement } from './blockFactory.js';
import { saveDocumentContent } from './documentManager.js';
import { updatePlaceholderVisibility } from './blockUtils.js';
import { showTooltip, hideTooltip } from './textContextMenuController.js';

let menuElement = null;
let targetBlockElement = null;
let fileInputElement = null;
let urlInputElement = null;
let urlLoadButton = null;
let uploadTabButton = null;
let linkTabButton = null;
let uploadTabContent = null;
let linkTabContent = null;
let currentActiveTab = 'upload';

const MAX_FILE_SIZE_MB = 5;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

function createMenuDOM() {
    if (menuElement) return;

    menuElement = document.createElement('div');
    menuElement.id = 'image-block-menu';
    menuElement.className = 'image-menu';
    menuElement.style.display = 'none';

    const tabContainer = document.createElement('div');
    tabContainer.className = 'image-menu-tabs';

    uploadTabButton = document.createElement('button');
    uploadTabButton.textContent = 'Загрузить';
    uploadTabButton.className = 'image-menu-tab active';
    uploadTabButton.dataset.tab = 'upload';
    uploadTabButton.addEventListener('mouseover', (e) => showTooltip(e.currentTarget, { text: "Загрузить файл с компьютера" }));
    uploadTabButton.addEventListener('mouseout', hideTooltip);


    linkTabButton = document.createElement('button');
    linkTabButton.textContent = 'Вставить ссылку';
    linkTabButton.className = 'image-menu-tab';
    linkTabButton.dataset.tab = 'link';
    linkTabButton.addEventListener('mouseover', (e) => showTooltip(e.currentTarget, { text: "Вставить изображение по ссылке" }));
    linkTabButton.addEventListener('mouseout', hideTooltip);

    tabContainer.appendChild(uploadTabButton);
    tabContainer.appendChild(linkTabButton);

    const contentContainer = document.createElement('div');
    contentContainer.className = 'image-menu-content';

    uploadTabContent = document.createElement('div');
    uploadTabContent.className = 'image-menu-tab-content active';
    uploadTabContent.dataset.tabContent = 'upload';

    const uploadButton = document.createElement('button');
    uploadButton.textContent = 'Выберите файл';
    uploadButton.className = 'image-menu-button';
    uploadButton.type = 'button';
    uploadButton.addEventListener('mouseover', (e) => showTooltip(e.currentTarget, { text: "Выбрать файл для загрузки" }));
    uploadButton.addEventListener('mouseout', hideTooltip);

    const maxSizeInfo = document.createElement('p');
    maxSizeInfo.className = 'image-menu-info';
    maxSizeInfo.textContent = `Максимальный размер изображения — ${MAX_FILE_SIZE_MB} МБ`;

    fileInputElement = document.createElement('input');
    fileInputElement.type = 'file';
    fileInputElement.accept = 'image/png, image/jpeg, image/gif, image/webp';
    fileInputElement.style.display = 'none';

    uploadTabContent.appendChild(uploadButton);
    uploadTabContent.appendChild(maxSizeInfo);
    uploadTabContent.appendChild(fileInputElement);

    linkTabContent = document.createElement('div');
    linkTabContent.className = 'image-menu-tab-content';
    linkTabContent.dataset.tabContent = 'link';

    urlInputElement = document.createElement('input');
    urlInputElement.type = 'text';
    urlInputElement.placeholder = 'Вставьте ссылку на изображение...';
    urlInputElement.className = 'image-menu-input';

    urlLoadButton = document.createElement('button');
    urlLoadButton.textContent = 'Загрузить';
    urlLoadButton.className = 'image-menu-button primary';
    urlLoadButton.type = 'button';
    urlLoadButton.addEventListener('mouseover', (e) => showTooltip(e.currentTarget, { text: "Загрузить изображение по URL" }));
    urlLoadButton.addEventListener('mouseout', hideTooltip);

    const linkInfo = document.createElement('p');
    linkInfo.className = 'image-menu-info';
    linkInfo.textContent = 'Работает с любым изображением из интернета';

    linkTabContent.appendChild(urlInputElement);
    linkTabContent.appendChild(urlLoadButton);
    linkTabContent.appendChild(linkInfo);

    contentContainer.appendChild(uploadTabContent);
    contentContainer.appendChild(linkTabContent);
    menuElement.appendChild(tabContainer);
    menuElement.appendChild(contentContainer);

    document.body.appendChild(menuElement);

    uploadTabButton.addEventListener('click', () => switchTab('upload'));
    linkTabButton.addEventListener('click', () => switchTab('link'));
    uploadButton.addEventListener('click', handleUploadButtonClick);
    fileInputElement.addEventListener('change', handleFileInputChange);
    urlLoadButton.addEventListener('click', handleUrlLoadButtonClick);
    urlInputElement.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            if (!urlLoadButton.disabled) {
                 handleUrlLoadButtonClick();
            }
        }
    });

    urlInputElement.addEventListener('input', () => {
        const isEmpty = urlInputElement.value.trim() === '';
        urlLoadButton.disabled = isEmpty;
    });
    urlLoadButton.disabled = true;
}

function switchTab(tabName) {
    if (currentActiveTab === tabName) return;

    currentActiveTab = tabName;

    uploadTabButton.classList.toggle('active', tabName === 'upload');
    linkTabButton.classList.toggle('active', tabName === 'link');

    uploadTabContent.classList.toggle('active', tabName === 'upload');
    linkTabContent.classList.toggle('active', tabName === 'link');

    if (tabName === 'link') {
        urlInputElement.focus();
    }
}

function positionMenu() {
    if (!menuElement || !targetBlockElement) return;

    const blockRect = targetBlockElement.getBoundingClientRect();
    const menuRect = menuElement.getBoundingClientRect();

    let top = blockRect.bottom + window.scrollY + 8;
    let left = blockRect.left + window.scrollX;

    left = blockRect.left + window.scrollX + (blockRect.width / 2) - (menuRect.width / 2);

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    if (left + menuRect.width > viewportWidth - 10) {
        left = viewportWidth - menuRect.width - 10;
    }
    if (top + menuRect.height > viewportHeight - 10) {
        top = blockRect.top + window.scrollY - menuRect.height - 8;
    }
    if (left < 10) left = 10;
    if (top < 10) top = 10;

    menuElement.style.top = `${top}px`;
    menuElement.style.left = `${left}px`;
}

function handleClickOutside(event) {
    if (menuElement && menuElement.style.display !== 'none' && !menuElement.contains(event.target)) {
        hideImageMenu();
    }
}

function handleUploadButtonClick() {
    fileInputElement?.click();
}

function handleFileInputChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
        alert('Пожалуйста, выберите файл изображения.');
        return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
        alert(`Файл слишком большой. Максимальный размер: ${MAX_FILE_SIZE_MB} МБ.`);
        return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
        const dataUrl = e.target?.result;
        if (typeof dataUrl === 'string') {
            replacePlaceholderWithImage(dataUrl);
            hideImageMenu();
        } else {
            console.error('Ошибка чтения файла.');
            alert('Не удалось прочитать файл изображения.');
        }
    };
    reader.onerror = () => {
        console.error('Ошибка FileReader:', reader.error);
        alert('Произошла ошибка при чтении файла.');
    };
    reader.readAsDataURL(file);

    event.target.value = '';
}

function handleUrlLoadButtonClick() {
    if (urlLoadButton.disabled) {
         return;
    }

    const url = urlInputElement?.value.trim();
    if (!url) {
        alert('Пожалуйста, вставьте ссылку на изображение.');
        urlInputElement?.focus();
        return;
    }

    if (!url.startsWith('http://') && !url.startsWith('https://')) {
         alert('Пожалуйста, введите корректный URL, начинающийся с http:// или https://');
         urlInputElement?.focus();
         return;
    }

    replacePlaceholderWithImage(url);
    hideImageMenu();
}

function replacePlaceholderWithImage(src) {
    if (!targetBlockElement || targetBlockElement.dataset.blockType !== 'image' || !src) {
        console.error('Image Replacement Error: Invalid target block or src.');
        return;
    }

    const blockId = targetBlockElement.dataset.blockId;

    targetBlockElement.innerHTML = '';
    targetBlockElement.classList.remove('image-placeholder-block');

    const imgElement = document.createElement('img');
    imgElement.src = src;
    imgElement.alt = "Загруженное изображение";
    imgElement.style.maxWidth = '100%';
    imgElement.style.display = 'block';
    imgElement.style.margin = 'auto';
    targetBlockElement.appendChild(imgElement);

    targetBlockElement.setAttribute('data-image-src', src);
    saveDocumentContent();

    if (document.activeElement) {
        document.activeElement.blur();
    }
}

export function initializeImageMenu() {
    createMenuDOM();
}

export function showImageMenu(blockElement) {
    if (!blockElement || blockElement.dataset.blockType !== 'image') return;
    if (!blockElement.classList.contains('image-placeholder-block')) {
         return;
    }
    if (!menuElement) createMenuDOM();

    targetBlockElement = blockElement;

    switchTab('upload');
    if (urlInputElement) urlInputElement.value = '';
    if (fileInputElement) fileInputElement.value = '';
    if (urlLoadButton) {
        urlLoadButton.disabled = true;
    }

    menuElement.style.display = 'block';
    positionMenu();

    setTimeout(() => {
        document.removeEventListener('click', handleClickOutside, { capture: true });
        document.addEventListener('click', handleClickOutside, { capture: true });
    }, 0);
}

export function hideImageMenu() {
    if (menuElement) {
        menuElement.style.display = 'none';
    }
    document.removeEventListener('click', handleClickOutside, { capture: true });
    targetBlockElement = null;
}