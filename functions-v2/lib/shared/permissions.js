"use strict";
// ============================================================================
// Permissões especiais delegáveis pelo CRIADOR da organização (lado servidor).
//
// Espelha `src/constants/orgPermissions.js` no frontend. Mantenha as chaves
// em sincronia entre os dois arquivos.
//
// Regra geral de autorização adotada nas Cloud Functions:
//   - role === 'creator'  => possui TODAS as permissões implicitamente.
//   - demais memberships  => só possuem a permissão se membership.permissions[key] === true.
// ============================================================================
Object.defineProperty(exports, "__esModule", { value: true });
exports.PERMISSOES_ACERVO = exports.PERMISSOES_ASSISTENTE = exports.ORG_PERMISSION_KEYS = void 0;
exports.hasOrgPermission = hasOrgPermission;
exports.hasAnyOrgPermission = hasAnyOrgPermission;
exports.sanitizePermissions = sanitizePermissions;
exports.ORG_PERMISSION_KEYS = [
    'edit_details',
    'manage_matters',
    'configure_expedientes',
    'configure_parcerias',
    'configure_jurimetria',
    'configure_panorama',
    'configure_secretaria',
    'manage_structure',
    'manage_metrics',
    'manage_modules',
    'configure_automation',
    'bulk_standardize',
    'delete_records',
    'configure_laboratorio',
    'configure_integracoes',
    'configure_ia',
    'configure_assistente',
    'configure_acervo',
    'acervo_enviar',
    'acervo_curar',
    'laboratorio_usar',
    'laboratorio_scripts',
];
/**
 * Indica se o membership possui a permissão informada. O criador sempre possui
 * todas as permissões.
 */
function hasOrgPermission(membership, key) {
    var _a;
    if (!membership)
        return false;
    if (membership.role === 'creator')
        return true;
    return ((_a = membership.permissions) === null || _a === void 0 ? void 0 : _a[key]) === true;
}
/**
 * Configurar o assistente / o acervo (Painel Administrativo › Assistente, Acervo, Qualidade e governança,
 * Automações do assistente). "Configurar o Laboratório" continua valendo pelas duas (docs/SECURITY_REFERENCE.md).
 */
exports.PERMISSOES_ASSISTENTE = ['configure_assistente', 'configure_laboratorio'];
exports.PERMISSOES_ACERVO = ['configure_acervo', 'configure_laboratorio'];
/** Tem ao menos uma das permissões? */
function hasAnyOrgPermission(membership, keys) {
    return keys.some((k) => hasOrgPermission(membership, k));
}
/**
 * Sanitiza um mapa de permissões recebido do cliente: mantém apenas as chaves
 * conhecidas e converte para booleano estrito. Qualquer chave desconhecida é
 * descartada e qualquer valor não-`true` vira `false`.
 */
function sanitizePermissions(input) {
    const source = (input && typeof input === 'object' ? input : {});
    const out = {};
    for (const key of exports.ORG_PERMISSION_KEYS) {
        out[key] = source[key] === true;
    }
    return out;
}
//# sourceMappingURL=permissions.js.map