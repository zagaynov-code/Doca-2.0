import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm';

// --- НАСТРОЙКА SUPABASE ---
// Замените значения ниже на ваши собственные URL и ключ из настроек проекта Supabase
const supabaseUrl = 'https://igzxsmiunqwfjhgolzue.supabase.co'; // <-- Вставьте сюда ваш URL
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlnenhzbWl1bnF3ZmpoZ29senVlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTQ3NTU5OTEsImV4cCI6MjA3MDMzMTk5MX0.3e82k2GseNZyyCobHYGIzGisdDS-JmxE7Rr-fuj5odY'; // <-- Вставьте сюда ваш анонимный ключ

// Создаем и экспортируем клиент Supabase
export const supabase = createClient(supabaseUrl, supabaseKey);

// --- ФУНКЦИИ ДЛЯ РАБОТЫ С ДОКУМЕНТАМИ ---

/**
 * Получает все документы из базы данных.
 * @returns {Promise<Array|null>} Массив документов или null в случае ошибки.
 */
export async function getDocuments() {
    const { data, error } = await supabase
        .from('documents')
        .select('*')
        .order('id', { ascending: true });

    if (error) {
        console.error('Ошибка при получении документов:', error);
        return null;
    }
    return data;
}

/**
 * Добавляет новый документ в базу данных.
 * @param {object} docData - Данные нового документа.
 * @returns {Promise<object|null>} Созданный документ или null в случае ошибки.
 */
export async function addDocument(docData) {
    const { data, error } = await supabase
        .from('documents')
        .insert([docData])
        .select()
        .single();

    if (error) {
        console.error('Ошибка при добавлении документа:', error);
        return null;
    }
    return data;
}

/**
 * Обновляет существующий документ в базе данных.
 * @param {number} docId - ID документа для обновления.
 * @param {object} updates - Объект с обновляемыми полями.
 * @returns {Promise<boolean>} true в случае успеха, иначе false.
 */
export async function updateDocument(docId, updates) {
    const { error } = await supabase
        .from('documents')
        .update(updates)
        .eq('id', docId);

    if (error) {
        console.error(`Ошибка при обновлении документа ${docId}:`, error);
        return false;
    }
    return true;
}

/**
 * Перемещает документ в корзину (устанавливает статус 'deleted').
 * @param {number} docId - ID документа для перемещения в корзину.
 * @returns {Promise<boolean>} true в случае успеха, иначе false.
 */
export async function moveDocumentToTrash(docId) {
    return await updateDocument(docId, { status: 'deleted', deletedTimestamp: new Date().toISOString() });
}

/**
 * Восстанавливает документ из корзины.
 * @param {number} docId - ID документа для восстановления.
 * @returns {Promise<boolean>} true в случае успеха, иначе false.
 */
export async function restoreDocumentFromTrash(docId) {
    return await updateDocument(docId, { status: 'active', deletedTimestamp: null });
}

/**
 * Окончательно удаляет документ из базы данных.
 * @param {number} docId - ID документа для удаления.
 * @returns {Promise<boolean>} true в случае успеха, иначе false.
 */
export async function permanentlyDeleteDocument(docId) {
    const { error } = await supabase
        .from('documents')
        .delete()
        .eq('id', docId);

    if (error) {
        console.error(`Ошибка при окончательном удалении документа ${docId}:`, error);
        return false;
    }
    return true;
}