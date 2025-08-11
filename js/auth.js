import { supabase } from './supabaseClient.js';

let currentUser = null;

async function fetchUser() {
    const { data: { user } } = await supabase.auth.getUser();
    currentUser = user;
    return currentUser;
}

export async function getCurrentUser() {
    if (currentUser) return currentUser;
    return await fetchUser();
}

export async function signUp(email, password) {
    const { data, error } = await supabase.auth.signUp({
        email: email,
        password: password,
    });
    if (error) {
        console.error('Ошибка регистрации:', error);
        alert(error.message);
        return null;
    }
    alert('Пожалуйста, проверьте свою почту для подтверждения регистрации.');
    return data.user;
}

export async function signIn(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({
        email: email,
        password: password,
    });
    if (error) {
        console.error('Ошибка входа:', error);
        alert(error.message);
        return null;
    }
    currentUser = data.user;
    return data.user;
}

export async function signInWithGoogle() {
    const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
    });
    if (error) {
        console.error('Ошибка входа через Google:', error);
        alert(error.message);
    }
}

export async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) {
        console.error('Ошибка выхода:', error);
        alert(error.message);
    }
    currentUser = null;
}

export function onAuthStateChange(callback) {
    supabase.auth.onAuthStateChange((event, session) => {
        currentUser = session?.user || null;
        callback(currentUser);
    });
}