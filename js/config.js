// My Text Editor 2.3/js/config.js
export const MAX_INDENT_LEVEL = 8; // Общий максимальный уровень вложенности
export const MAX_OL_INDENT_LEVEL = 2; // Макс. уровень для авто-форматирования OL (было 7, вернул к вашему значению)
export const MAX_UL_INDENT_LEVEL = 2; // Макс. уровень для авто-форматирования UL (было 7, вернул к вашему значению)
export const SPACES_PER_INDENT = 4;   // Для парсинга вставки - ДОБАВЛЕН EXPORT
export const NESTED_BLOCK_INDENT_STEP = 28; // Шаг отступа в px для DND и стилей

export const NEW_PARAGRAPH_SUGGESTION_MARKER = '↵'; 
export const BLOCK_FORMAT_PLACEHOLDER_TEXT = '[Блок]'; 

export const INTERNAL_LINK_PREFIX = '#doc-'; // БЫЛ doc://, ИЗМЕНИЛ НА #doc- КАК В ДРУГИХ ФАЙЛАХ (например, linkMenuController)

export const INITIAL_CONTENT = {
    id: 1,
    title: 'Начальный документ',
    content: {
        blocks: [
            {
                id: 1, 
                type: 'p',
                html: 'Это ваш первый редактируемый блок!'
            }
        ]
    },
    suggestions: [],
    comments: []
};

export const PLACEHOLDER_TEXTS = {
    p: 'Введите текст или / для команд...',
    h1: 'Заголовок 1',
    h2: 'Заголовок 2',
    h3: 'Заголовок 3',
    h4: 'Заголовок 4',
    h5: 'Заголовок 5',
    h6: 'Заголовок 6',
    li: 'Пункт списка',
    todo: 'Задача',
    quote: 'Цитата',
    callout: 'Примечание...',
    toggle: 'Заголовок списка',
    img: '', 
    code: 'Введите код...'
};

export const DEFAULT_COLORS = [
    '#FF6900', '#FCB900', '#7BDCB5', '#00D084', '#8ED1FC',
    '#0693E3', '#ABB8C3', '#EB144C', '#F78DA7', '#9900EF'
];

export const DEFAULT_HIGHLIGHTS = [
    'rgba(255, 105, 0, 0.3)', 'rgba(252, 185, 0, 0.3)', 'rgba(123, 220, 181, 0.3)',
    'rgba(0, 208, 132, 0.3)', 'rgba(142, 209, 252, 0.3)', 'rgba(6, 147, 227, 0.3)',
    'rgba(171, 184, 195, 0.3)', 'rgba(235, 20, 76, 0.3)', 'rgba(247, 141, 167, 0.3)',
    'rgba(153, 0, 239, 0.3)'
];