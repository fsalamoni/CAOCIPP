import React from 'react';
import { cn } from "@/lib/utils";
import { FolderSearch } from "lucide-react";

/**
 * Estado vazio. `compact` serve a espaços estreitos (coluna do Quadro): ícone pequeno,
 * título em texto normal e sem a descrição, para não virar uma palavra por linha.
 */
export default function EmptyState({
    icon: Icon = FolderSearch,
    title = "Nenhum resultado encontrado",
    description = "Tente ajustar seus filtros para encontrar o que procura.",
    action,
    className,
    compact = false
}) {
    if (compact) {
        return (
            <div className={cn("flex flex-col items-center justify-center gap-2 px-2 py-8 text-center", className)}>
                <Icon className="w-6 h-6 text-slate-400 dark:text-slate-500" strokeWidth={1.5} aria-hidden />
                <p className="text-sm text-slate-600 dark:text-slate-300">{title}</p>
                {action}
            </div>
        );
    }
    return (
        <div className={cn("flex flex-col items-center justify-center p-8 text-center animate-in fade-in duration-500", className)}>
            <div className="bg-slate-50 dark:bg-slate-700 p-6 rounded-full border border-slate-100 dark:border-slate-600 mb-4 shadow-sm">
                <Icon className="w-12 h-12 text-slate-300 dark:text-slate-400" strokeWidth={1.5} />
            </div>
            <h3 className="text-lg font-semibold text-slate-700 dark:text-slate-200 mb-2">
                {title}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto mb-6 leading-relaxed">
                {description}
            </p>
            {action && (
                <div className="mt-2">
                    {action}
                </div>
            )}
        </div>
    );
}
