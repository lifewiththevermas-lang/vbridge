import React, { useState } from 'react';
import { BookMarked, Check, Edit3, Plus, Trash2, X } from 'lucide-react';
import { CorridorId, GlossaryTerm } from '../types';
import { CustomDropdown, DropdownOption } from './CustomDropdown';

interface GlossaryViewProps {
  terms: GlossaryTerm[];
  onSaveTerms: (terms: GlossaryTerm[]) => void;
}

const CORRIDOR_OPTIONS: DropdownOption<CorridorId | 'all'>[] = [
  { value: 'all', label: 'All Corridors', description: 'Apply across both Mexico and Family Bridge' },
  { value: 'family', label: 'Family Bridge', description: 'Hindi / Chhattisgarhi ↔ AU English' },
  { value: 'mexico', label: 'Mexico Everyday', description: 'English ↔ Mexican Spanish' },
];

const CATEGORY_OPTIONS: DropdownOption<GlossaryTerm['category']>[] = [
  { value: 'family', label: 'Family Name / Kinship' },
  { value: 'medical', label: 'Medication / Health' },
  { value: 'place', label: 'Address / Landmark' },
  { value: 'name', label: 'Person Name' },
  { value: 'other', label: 'Other Custom Term' },
];

export const GlossaryView: React.FC<GlossaryViewProps> = ({ terms, onSaveTerms }) => {
  const [termInput, setTermInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [corridorInput, setCorridorInput] = useState<CorridorId | 'all'>('all');
  const [categoryInput, setCategoryInput] = useState<GlossaryTerm['category']>('family');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTerm, setEditTerm] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = termInput.trim();
    if (!cleaned) return;
    const newItem: GlossaryTerm = {
      id: `gloss-${Date.now()}`,
      term: cleaned,
      corridor: corridorInput,
      category: categoryInput,
      notes: notesInput.trim(),
      enabled: true,
    };
    onSaveTerms([newItem, ...terms]);
    setTermInput('');
    setNotesInput('');
  };

  const toggleEnabled = (id: string) => {
    onSaveTerms(terms.map((t) => (t.id === id ? { ...t, enabled: !t.enabled } : t)));
  };

  const deleteTerm = (id: string) => {
    onSaveTerms(terms.filter((t) => t.id !== id));
  };

  const startEdit = (item: GlossaryTerm) => {
    setEditingId(item.id);
    setEditTerm(item.term);
    setEditNotes(item.notes);
  };

  const saveEdit = (id: string) => {
    const cleaned = editTerm.trim();
    if (!cleaned) return;
    onSaveTerms(
      terms.map((t) => (t.id === id ? { ...t, term: cleaned, notes: editNotes.trim() } : t))
    );
    setEditingId(null);
  };

  return (
    <div className="space-y-4">
      <div className="vb-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <BookMarked className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <h2 className="text-lg font-extrabold">Custom Glossary (Personal Dictionary)</h2>
              <p className="text-xs vb-text-muted">
                Protected words preserved verbatim during AI translation — family nicknames (Dadi,
                Nani, Beta, Chhoti), street addresses, and exact medication names.
              </p>
            </div>
          </div>
          <span className="text-xs font-bold px-3 py-1 rounded-full vb-subtle vb-text-secondary shrink-0">
            {terms.filter((t) => t.enabled).length} Active
          </span>
        </div>

        <form onSubmit={handleAdd} className="space-y-3 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="glossary-term-input"
                className="block text-xs font-semibold uppercase tracking-wider vb-text-muted mb-1.5"
              >
                Term / Name to Preserve
              </label>
              <input
                id="glossary-term-input"
                type="text"
                value={termInput}
                onChange={(e) => setTermInput(e.target.value)}
                placeholder="e.g., Dadi, Colonia Roma, Losartan 50mg"
                className="w-full min-h-[48px] rounded-xl vb-subtle px-3.5 text-sm placeholder:text-slate-400 focus:border-teal-500 outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="glossary-notes-input"
                className="block text-xs font-semibold uppercase tracking-wider vb-text-muted mb-1.5"
              >
                Context Note (Optional)
              </label>
              <input
                id="glossary-notes-input"
                type="text"
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="e.g., Keep exact nickname or dosage"
                className="w-full min-h-[48px] rounded-xl vb-subtle px-3.5 text-sm placeholder:text-slate-400 focus:border-teal-500 outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
            <CustomDropdown
              label="Corridor"
              value={corridorInput}
              options={CORRIDOR_OPTIONS}
              onChange={setCorridorInput}
            />
            <CustomDropdown
              label="Category"
              value={categoryInput}
              options={CATEGORY_OPTIONS}
              onChange={setCategoryInput}
            />
            <button
              type="submit"
              disabled={!termInput.trim()}
              className="min-h-[48px] w-full rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-45 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 px-4 py-2.5 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Protected Term
            </button>
          </div>
        </form>
      </div>

      {/* Glossary List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {terms.map((item) => {
          const isEditing = editingId === item.id;
          return (
            <article
              key={item.id}
              className={`vb-card rounded-2xl p-4 flex flex-col justify-between gap-3 transition ${
                item.enabled ? 'opacity-100' : 'opacity-60'
              }`}
            >
              {isEditing ? (
                <div className="space-y-2.5">
                  <input
                    type="text"
                    value={editTerm}
                    onChange={(e) => setEditTerm(e.target.value)}
                    aria-label="Edit term"
                    className="w-full min-h-[44px] rounded-xl vb-subtle px-3 text-sm font-bold outline-none focus:border-teal-500"
                  />
                  <input
                    type="text"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    aria-label="Edit term notes"
                    className="w-full min-h-[44px] rounded-xl vb-subtle px-3 text-xs outline-none focus:border-teal-500"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => saveEdit(item.id)}
                      className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-500 text-slate-950 font-bold text-xs px-3 cursor-pointer"
                    >
                      <Check className="w-4 h-4" /> Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="min-h-[44px] px-3 inline-flex items-center justify-center gap-1 rounded-xl vb-subtle text-xs font-semibold cursor-pointer"
                    >
                      <X className="w-4 h-4" /> Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-lg font-extrabold break-words">{item.term}</span>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full vb-subtle vb-text-secondary shrink-0">
                        {item.corridor === 'all' ? 'All' : item.corridor} • {item.category}
                      </span>
                    </div>
                    {item.notes && (
                      <p className="text-xs vb-text-secondary leading-relaxed">{item.notes}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => toggleEnabled(item.id)}
                      className={`min-h-[44px] px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        item.enabled
                          ? 'bg-teal-500/15 text-teal-300 border-teal-500/40'
                          : 'vb-subtle vb-text-muted border-transparent'
                      }`}
                    >
                      {item.enabled ? 'Active in Prompts' : 'Paused'}
                    </button>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        aria-label={`Edit ${item.term}`}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl vb-subtle hover:border-teal-400 vb-text-secondary transition cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteTerm(item.id)}
                        aria-label={`Delete ${item.term}`}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl vb-subtle hover:bg-rose-500/20 hover:text-rose-300 vb-text-muted transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
};
