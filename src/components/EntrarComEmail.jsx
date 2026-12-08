import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';
import {
    createUserWithEmailAndPassword, isSignInWithEmailLink, sendEmailVerification, sendPasswordResetEmail, sendSignInLinkToEmail,
    signInWithEmailAndPassword, signInWithEmailLink, updateProfile,
} from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { Loader2 } from 'lucide-react';
import { auth, db } from '@/config/firebase';
import { useAuth } from '@/lib/FirebaseAuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const CHAVE_EMAIL = 'portal-email';
const RODAPE_PORTAL = 'Convite vencido ou não recebido? Peça um novo à secretaria do órgão que conduz o processo.';

/** Mensagem em português para o erro do Firebase Auth. */
export function mensagemDoErro(c = '') {
    if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'E-mail ou senha incorretos';
    if (c.includes('email-already-in-use')) return 'Já existe conta com este e-mail. Use “Entrar” ou “Esqueci a senha”.';
    if (c.includes('weak-password') || c.includes('password-does-not-meet-requirements')) return 'Use uma senha com pelo menos 6 caracteres';
    if (c.includes('invalid-email')) return 'E-mail inválido';
    if (c.includes('invalid-action-code')) return 'O link de acesso venceu ou já foi usado. Peça outro.';
    if (c.includes('operation-not-allowed')) return 'Este jeito de entrar está desligado. Avise a administração.';
    if (c.includes('too-many-requests')) return 'Muitas tentativas. Espere alguns minutos e tente de novo.';
    if (c.includes('network-request-failed')) return 'Sem conexão. Verifique a internet.';
    return 'Não foi possível entrar';
}

/**
 * Entrar: Google, e-mail e senha (com "Criar conta" e "Esqueci a senha") ou
 * link por e-mail. Usado na página inicial, no Portal das partes e nas Disputas.
 * Os e-mails (confirmação, nova senha, link) saem pelo próprio Firebase Auth,
 * não pelo Resend, então chegam a qualquer endereço.
 */
export function Entrar({ convite, titulo, texto, rodape = RODAPE_PORTAL }) {
    const { signInWithGoogle } = useAuth();
    const [modo, setModo] = useState('entrar'); // entrar | criar | link
    const [nome, setNome] = useState('');
    const [email, setEmail] = useState(() => { try { return localStorage.getItem(CHAVE_EMAIL) || ''; } catch { return ''; } });
    const [senha, setSenha] = useState('');
    const [ocupado, setOcupado] = useState(false);
    const [linkEnviado, setLinkEnviado] = useState(false);
    const [pedirEmailDoLink, setPedirEmailDoLink] = useState(false);

    // Volta do link mágico: termina o acesso com o e-mail guardado (ou pede para confirmar).
    useEffect(() => {
        if (!isSignInWithEmailLink(auth, window.location.href)) return;
        let guardado = '';
        try { guardado = localStorage.getItem(CHAVE_EMAIL) || ''; } catch { guardado = ''; }
        if (!guardado) { setPedirEmailDoLink(true); setModo('link'); return; }
        setOcupado(true);
        signInWithEmailLink(auth, guardado, window.location.href)
            .catch(() => toast.error('O link de acesso venceu ou já foi usado. Peça outro.'))
            .finally(() => setOcupado(false));
    }, []);

    const guardarEmail = (e) => { try { localStorage.setItem(CHAVE_EMAIL, e); } catch { /* sem armazenamento */ } };

    const enviar = async (e) => {
        e.preventDefault();
        setOcupado(true);
        try {
            guardarEmail(email.trim());
            if (modo === 'criar') {
                const cred = await createUserWithEmailAndPassword(auth, email.trim(), senha);
                const n = nome.trim();
                if (n) {
                    await updateProfile(cred.user, { displayName: n });
                    // O perfil no banco nasce antes do nome (onAuthStateChanged); grava o nome nele.
                    await setDoc(doc(db, 'users', cred.user.uid), { full_name: n, platform_name: n, updated_at: serverTimestamp() }, { merge: true })
                        .catch(() => { /* o nome fica no Auth; o perfil pode ser editado depois */ });
                }
                await cred.user.getIdToken(true);
                sendEmailVerification(cred.user).catch(() => { /* confirmação é opcional para entrar */ });
            } else if (modo === 'link') {
                if (pedirEmailDoLink) {
                    await signInWithEmailLink(auth, email.trim(), window.location.href);
                } else {
                    await sendSignInLinkToEmail(auth, email.trim(), { url: window.location.href, handleCodeInApp: true });
                    setLinkEnviado(true);
                }
            } else {
                await signInWithEmailAndPassword(auth, email.trim(), senha);
            }
        } catch (err) {
            toast.error(mensagemDoErro(err?.code || ''));
        } finally {
            setOcupado(false);
        }
    };

    const recuperar = async () => {
        if (!email.trim()) { toast.error('Informe o e-mail'); return; }
        try {
            await sendPasswordResetEmail(auth, email.trim());
            toast.success('Se houver conta com este e-mail, enviamos o link para criar nova senha');
        } catch {
            toast.error('Não foi possível enviar o e-mail');
        }
    };

    return (
        <div className="max-w-md mx-auto space-y-4">
            <div className="text-center space-y-1">
                <h1 className="text-2xl font-semibold">{convite ? 'Entre para aceitar o convite' : titulo || 'Portal das partes'}</h1>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                    {texto || <>Aqui você acompanha os processos em que participa, lê todos os documentos, baixa o processo completo e se manifesta a qualquer momento.
                        Para entrar pela primeira vez, use o link de convite que recebeu.</>}
                </p>
            </div>
            <Card>
                <CardContent className="pt-6 space-y-4">
                    <Button variant="outline" className="w-full" disabled={ocupado} onClick={() => signInWithGoogle().catch(() => {})}>Entrar com Google</Button>
                    <div className="text-center text-xs text-slate-400">ou</div>
                    {linkEnviado ? (
                        <div role="status" className="rounded-md bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 p-3 text-sm">
                            Enviamos um link de acesso para <b>{email}</b>. Abra o e-mail neste aparelho e toque no link. Ele vale por pouco tempo.
                        </div>
                    ) : (
                        <form onSubmit={enviar} className="space-y-3">
                            {modo === 'criar' && <div><Label htmlFor="pt-nome">Nome</Label><Input id="pt-nome" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" /></div>}
                            <div><Label htmlFor="pt-email">E-mail</Label><Input id="pt-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" /></div>
                            {modo !== 'link' && <div><Label htmlFor="pt-senha">Senha</Label><Input id="pt-senha" type="password" required minLength={6} value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete={modo === 'criar' ? 'new-password' : 'current-password'} /></div>}
                            {modo === 'link' && <p className="text-xs text-slate-600 dark:text-slate-400">{pedirEmailDoLink ? 'Confirme o e-mail que recebeu o link para concluir o acesso.' : 'Você recebe um link por e-mail e entra sem senha.'}</p>}
                            <Button type="submit" className="w-full" disabled={ocupado}>
                                {ocupado && <Loader2 className="w-4 h-4 animate-spin mr-2" aria-hidden />}{modo === 'criar' ? 'Criar conta' : modo === 'link' ? (pedirEmailDoLink ? 'Concluir acesso' : 'Enviar link de acesso') : 'Entrar'}
                            </Button>
                        </form>
                    )}
                    <div className="flex flex-wrap justify-between gap-2 text-sm">
                        <Button variant="link" className="px-0 h-auto" onClick={() => { setModo(modo === 'criar' ? 'entrar' : 'criar'); setLinkEnviado(false); }}>{modo === 'criar' ? 'Já tenho conta' : 'Criar conta com senha'}</Button>
                        {modo !== 'link' && <Button variant="link" className="px-0 h-auto" onClick={() => setModo('link')}>Entrar sem senha (link por e-mail)</Button>}
                        {modo === 'link' && <Button variant="link" className="px-0 h-auto" onClick={() => { setModo('entrar'); setLinkEnviado(false); }}>Entrar com senha</Button>}
                        {modo === 'entrar' && <Button variant="link" className="px-0 h-auto" onClick={recuperar}>Esqueci a senha</Button>}
                    </div>
                </CardContent>
            </Card>
            {rodape && <p className="text-xs text-slate-600 dark:text-slate-400 text-center">{rodape}</p>}
            <p className="text-xs text-slate-600 dark:text-slate-400 text-center">
                Ao entrar, você concorda com os <Link to="/Terms" className="underline underline-offset-2">Termos de uso</Link> e
                {' '}a <Link to="/Privacidade" className="underline underline-offset-2">Política de privacidade</Link>.
            </p>
        </div>
    );
}
