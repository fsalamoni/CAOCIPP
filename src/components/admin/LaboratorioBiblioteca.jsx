import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Library, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import ErroQuery from '@/components/secretaria/ErroQuery';
import { platformLaboratorio } from '@/services/laboratorioService';
import PersoEditor from '@/components/laboratorio/PersoEditor';

/**
 * Administração da plataforma › Laboratório › Biblioteca (etapa 9): agentes, skills e
 * pipelines que os órgãos copiam e adaptam. Sem modelos nem documentos (são de cada órgão).
 */
export default function LaboratorioBiblioteca() {
    const q = useQuery({ queryKey: ['plat-lab-biblioteca'], queryFn: () => platformLaboratorio('biblioteca_obter') });
    const [bib, setBib] = useState(null);
    const [mudou, setMudou] = useState(false);
    const [salvando, setSalvando] = useState(false);
    useEffect(() => { if (q.data) { setBib(q.data.biblioteca); setMudou(false); } }, [q.data]);
    const salvar = async () => {
        setSalvando(true);
        try { const r = await platformLaboratorio('biblioteca_salvar', { biblioteca: bib }); setBib(r.biblioteca); setMudou(false); toast.success('Biblioteca salva.'); } catch (err) { toast.error(err?.message || 'Não foi possível salvar.'); } finally { setSalvando(false); }
    };
    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><Library className="h-5 w-5" aria-hidden /> Biblioteca de agentes, skills e pipelines</CardTitle>
                <CardDescription>Os órgãos copiam daqui (Painel Administrativo › Laboratório › Agentes e skills) e adaptam a cópia. Mudar a biblioteca não muda as cópias já feitas. Os kits prontos do SIGO (itens com id que começa por "sigo-") já vêm com o sistema e aparecem para os órgãos ao lado destes.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
                {q.isLoading && <div role="status" className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando…</div>}
                {q.isError && <ErroQuery q={q} />}
                {bib && (<>
                    <PersoEditor perso={bib} mudar={(p) => { setBib(p); setMudou(true); }} modelos={null} ferramentas={q.data?.ferramentas || []} />
                    <div className="flex items-center gap-2">
                        <Button id="biblioteca-salvar" onClick={salvar} disabled={salvando || !mudou} className="gap-1.5">{salvando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Salvar biblioteca</Button>
                        {mudou && <span role="status" className="text-sm text-amber-700 dark:text-amber-300">Há mudanças não salvas.</span>}
                    </div>
                </>)}
            </CardContent>
        </Card>
    );
}
