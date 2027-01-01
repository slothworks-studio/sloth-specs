import React from 'react';
import { SCALAR_TYPES, type SchemaDef, type TypeRef } from '../../model/types';
import { Select } from './Select';

interface TypeRefEditorProps {
  value: TypeRef;
  schemas: SchemaDef[];
  onChange: (next: TypeRef) => void;
  compact?: boolean;
}

export const TypeRefEditor: React.FC<TypeRefEditorProps> = ({
  value,
  schemas,
  onChange,
  compact = false,
}) => {
  const switchKind = (kind: 'scalar' | 'ref') => {
    if (kind === value.kind) return;
    if (kind === 'ref') {
      onChange({
        kind: 'ref',
        refSchemaId: schemas[0]?.id ?? '',
        isList: value.isList,
        optional: value.optional,
      });
    } else {
      onChange({
        kind: 'scalar',
        scalarType: 'string',
        isList: value.isList,
        optional: value.optional,
      });
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
      <div className="inline-flex rounded border qs-border overflow-hidden text-[11px] shrink-0">
        <button
          type="button"
          onClick={() => switchKind('scalar')}
          className={`px-2 py-1 cursor-pointer transition-colors ${
            value.kind === 'scalar'
              ? 'bg-cyan-600 text-white font-semibold'
              : 'qs-surface-2 qs-muted hover:opacity-90'
          }`}
        >
          Scalar
        </button>
        <button
          type="button"
          onClick={() => switchKind('ref')}
          disabled={schemas.length === 0}
          className={`px-2 py-1 cursor-pointer transition-colors disabled:opacity-40 ${
            value.kind === 'ref'
              ? 'bg-cyan-600 text-white font-semibold'
              : 'qs-surface-2 qs-muted hover:opacity-90'
          }`}
        >
          Ref
        </button>
      </div>

      {value.kind === 'scalar' ? (
        <>
          <Select
            ariaLabel="Scalar type"
            size="xs"
            mono
            value={value.scalarType ?? 'string'}
            onChange={(nextScalar) =>
              onChange({
                ...value,
                scalarType: nextScalar as TypeRef['scalarType'],
                enumValues: nextScalar === 'enum' ? value.enumValues ?? [] : undefined,
              })
            }
            options={SCALAR_TYPES.map((t) => ({ value: t, label: t }))}
            className="!w-auto min-w-[104px]"
          />
          {value.scalarType === 'enum' && (
            <input
              type="text"
              placeholder="a, b, c"
              aria-label="Enum values"
              value={(value.enumValues ?? []).join(', ')}
              onChange={(e) =>
                onChange({
                  ...value,
                  enumValues: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className={`qs-input !py-1 !px-2 !text-xs font-mono ${compact ? '!w-32' : '!w-44'}`}
            />
          )}
        </>
      ) : (
        <Select
          ariaLabel="Referenced schema"
          size="xs"
          mono
          value={value.refSchemaId ?? ''}
          onChange={(refSchemaId) => onChange({ ...value, refSchemaId })}
          placeholder="No schemas"
          options={schemas.map((s) => ({ value: s.id, label: `${s.title} (${s.id})` }))}
          className="!w-auto min-w-[150px] max-w-[220px]"
        />
      )}

      <button
        type="button"
        title="List / array modifier ([])"
        onClick={() => onChange({ ...value, isList: !value.isList })}
        className={`px-2 py-1 rounded border text-xs font-mono font-semibold cursor-pointer transition-colors ${
          value.isList
            ? 'bg-emerald-600/20 border-emerald-500 text-emerald-700 dark:text-emerald-300'
            : 'qs-border qs-muted hover:opacity-90'
        }`}
      >
        []
      </button>
      <button
        type="button"
        title="Optional modifier (?)"
        onClick={() => onChange({ ...value, optional: !value.optional })}
        className={`px-2 py-1 rounded border text-xs font-mono font-semibold cursor-pointer transition-colors ${
          value.optional
            ? 'bg-amber-600/20 border-amber-500 text-amber-700 dark:text-amber-300'
            : 'qs-border qs-muted hover:opacity-90'
        }`}
      >
        ?
      </button>
    </div>
  );
};
