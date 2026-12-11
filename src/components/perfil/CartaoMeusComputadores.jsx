import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Laptop } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useFlag } from '@/lib/FeatureFlagsContext';
import { FEATURE_FLAGS } from '@/constants/featureFlags';
import MeusComputadores from '@/components/computadores/MeusComputadores';

/**
 * Perfil › Meus computadores (docs/COMPUTADORES.md). Cada pessoa pareia o próprio computador aqui, por
 * órgão, sem precisar do Laboratório. `?orgao=` escolhe o órgão; `#meus-computadores` rola até o cartão
 * (os avisos da Jurimetria e do Laboratório mandam para cá).
 */
export default function CartaoMeusComputadores({ organizations = [] }) {
    const lab = useFlag(FEATURE_FLAGS.LABORATORIO.key);
    const tribunal = useFlag(FEATURE_FLAGS.AUTOMACOES_TRIBUNAL.key);
    const [params] = useSearchParams();
    const pedido = params.get('orgao');
    const [orgId, setOrgId] = useState('');
    const ref = useRef(null);
    useEffect(() => {
        if (!organizations.length) return;
        setOrgId((atual) => atual || (organizations.some((o) => o.id === pedido) ? pedido : organizations[0].id));
    }, [organizations, pedido]);
    useEffect(() => {
        if (orgId && window.location.hash === '#meus-computadores') ref.current?.scrollIntoView({ block: 'start' });
    }, [orgId]);
    if ((!lab && !tribunal) || !organizations.length) return null;
    return (
        <Card ref={ref} id="meus-computadores" className="scroll-mt-20">
            <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                    <Laptop className="w-5 h-5" aria-hidden />
                    Meus computadores
                    {organizations.length > 1 && (
                        <label className="ml-auto flex items-center gap-2 text-sm font-normal text-slate-700 dark:text-slate-200">
                            Órgão
                            <select
                                id="meus-computadores-orgao" value={orgId} onChange={(e) => setOrgId(e.target.value)}
                                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-900"
                            >
                                {organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                            </select>
                        </label>
                    )}
                </CardTitle>
            </CardHeader>
            <CardContent>{orgId && <MeusComputadores key={orgId} orgId={orgId} />}</CardContent>
        </Card>
    );
}
