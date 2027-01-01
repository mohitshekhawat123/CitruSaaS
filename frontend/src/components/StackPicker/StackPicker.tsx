import React from 'react';
import { Check, Lock } from 'lucide-react';
import {
    StackSelection, StackOption, languageOptions, authOptions,
    databaseOptions, extraOptions, describeStack,
} from '../../types/config';

interface StackPickerProps {
    value: StackSelection;
    onChange: (next: StackSelection) => void;
    /** Existing project: language locked, auth/database locked once chosen. */
    locked?: { language?: boolean; auth?: boolean; database?: boolean };
}

const optionClass = (selected: boolean, disabled: boolean) =>
    `flex w-full items-center gap-3 rounded-lg border px-3.5 py-3 text-left transition ${
        disabled
            ? 'cursor-not-allowed border-[#1f2937] bg-[#0b0f14] opacity-45'
            : selected
              ? 'border-[#f97316] bg-[#2a1a08]'
              : 'border-[#263449] bg-[#0e141d] hover:border-[#334155]'
    }`;

function RadioGroup<T extends string>(props: {
    title: string;
    hint: string;
    options: StackOption<T>[];
    value: T;
    disabled?: boolean;
    onPick: (id: T) => void;
}) {
    return (
        <div>
            <p className="mb-2.5 flex items-center gap-2 text-sm font-medium text-slate-200">
                {props.title}
                <span className="font-normal text-slate-500">{props.hint}</span>
                {props.disabled && <Lock size={12} className="text-slate-500" />}
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label={props.title}>
                {props.options.map((opt) => {
                    const selected = props.value === opt.id;
                    return (
                        <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            disabled={props.disabled}
                            onClick={() => props.onPick(opt.id)}
                            className={optionClass(selected, !!props.disabled)}
                        >
                            <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border ${selected ? 'border-[#f97316] bg-[#f97316]' : 'border-[#334155]'}`}>
                                {selected && <span className="h-[7px] w-[7px] rounded-full bg-[#1a0e02]" />}
                            </span>
                            <span className="min-w-0">
                                <span className="block text-[13.5px] font-semibold text-white">{opt.name}</span>
                                <span className="block truncate text-[12px] text-slate-500">{opt.blurb}</span>
                            </span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

const StackPicker: React.FC<StackPickerProps> = ({ value, onChange, locked }) => {
    const toggleExtra = (id: StackSelection['extras'][number]) =>
        onChange({
            ...value,
            extras: value.extras.includes(id)
                ? value.extras.filter((e) => e !== id)
                : [...value.extras, id],
        });

    return (
        <div className="space-y-6">
            <RadioGroup
                title="Language"
                hint="— pick one for the whole project"
                options={languageOptions}
                value={value.language}
                disabled={locked?.language}
                onPick={(language) => onChange({ ...value, language })}
            />
            <RadioGroup
                title="Auth"
                hint="— pick one"
                options={authOptions}
                value={value.auth}
                disabled={locked?.auth}
                onPick={(auth) => onChange({ ...value, auth })}
            />
            <RadioGroup
                title="Database"
                hint="— pick one"
                options={databaseOptions}
                value={value.database}
                disabled={locked?.database}
                onPick={(database) => onChange({ ...value, database })}
            />
            <div>
                <p className="mb-2.5 text-sm font-medium text-slate-200">
                    Extras <span className="font-normal text-slate-500">— pick any</span>
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                    {extraOptions.map((opt) => {
                        const selected = value.extras.includes(opt.id);
                        return (
                            <button
                                key={opt.id}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => toggleExtra(opt.id)}
                                className={optionClass(selected, false)}
                            >
                                <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border ${selected ? 'border-[#f97316] bg-[#f97316] text-[#1a0e02]' : 'border-[#334155] text-transparent'}`}>
                                    <Check size={11} strokeWidth={4} />
                                </span>
                                <span className="min-w-0">
                                    <span className="block text-[13.5px] font-semibold text-white">{opt.name}</span>
                                    <span className="block truncate text-[12px] text-slate-500">{opt.blurb}</span>
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>
            <div className="rounded-lg border border-[#84cc16]/30 bg-[#16220a] px-4 py-3">
                <p className="text-[12px] font-medium uppercase tracking-wide text-lime-400">Your stack</p>
                <p className="mt-1 text-[14px] font-semibold text-white">{describeStack(value)}</p>
                <p className="mt-1 text-[12.5px] text-slate-400">
                    Generated as one linked, ready-to-run project — dependencies, env vars and routes wired together.
                </p>
            </div>
        </div>
    );
};

export default StackPicker;
