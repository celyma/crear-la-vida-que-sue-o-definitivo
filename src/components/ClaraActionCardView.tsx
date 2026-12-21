import React, { useState } from 'react';
import { CheckCircle2, Clock, Loader2, Pencil, RotateCcw, Undo2 } from 'lucide-react';
import { formatAgendaDateEs, getAgendaItemIcon, getAgendaKindLabel } from '../lib/agendaHelpers.ts';
import { AGENDA_CATEGORIES, AGENDA_PRIORITIES, type ClaraActionCard } from '../types.ts';

interface ClaraActionCardViewProps {
  card: ClaraActionCard;
  onEditAgendaItem?: (itemId: string) => void;
  onUndoActionCard?: (card: ClaraActionCard) => Promise<void>;
}

const OP_LABELS: Record<ClaraActionCard['operation'], string> = {
  created: 'Agendado',
  updated: 'Actualizado',
  toggled: 'Estado actualizado',
  deleted: 'Eliminado',
};

export function ClaraActionCardView({
  card,
  onEditAgendaItem,
  onUndoActionCard,
}: ClaraActionCardViewProps) {
  const [undoing, setUndoing] = useState(false);

  const catMeta = AGENDA_CATEGORIES.find((c) => c.id === card.category) || AGENDA_CATEGORIES[0];
  const prioMeta = AGENDA_PRIORITIES.find((p) => p.id === card.priority) || AGENDA_PRIORITIES[1];
  const iconSrc = getAgendaItemIcon({
    kind: card.kind,
    title: card.title,
    category: card.category,
  });
  const kindLabel = getAgendaKindLabel(card.kind);
  const dateLabel = card.date ? formatAgendaDateEs(card.date) : '';
  const timeLabel = card.startTime
    ? card.endTime
      ? `${card.startTime}–${card.endTime}`
      : card.startTime
    : '';

  const canEdit = Boolean(
    onEditAgendaItem && card.itemId && card.operation !== 'deleted' && !card.undone
  );
  const canUndo = Boolean(onUndoActionCard && !card.undone);

  const handleUndo = async () => {
    if (!onUndoActionCard || undoing || card.undone) return;
    setUndoing(true);
    try {
      await onUndoActionCard(card);
    } finally {
      setUndoing(false);
    }
  };

  return (
    <div
      className={`rounded-2xl border-2 px-2.5 py-2 flex items-start gap-2.5 transition-all ${
        card.undone
          ? 'border-[#4A2E1B]/25 bg-[#FBF5E6]/70 opacity-75'
          : card.operation === 'deleted'
          ? 'border-[#C5422D]/45 bg-[#FAD3CB]/45'
          : card.completed
          ? 'border-[#3C6E29]/45 bg-[#E8F2DF]/75'
          : 'border-[#4A2E1B]/35 bg-[#FFFDF7]'
      }`}
    >
      <div className="w-10 h-10 rounded-xl border border-[#4A2E1B]/25 bg-[#FAF4E4] overflow-hidden shrink-0 flex items-center justify-center">
        <img
          src={iconSrc}
          alt={kindLabel}
          className="w-full h-full object-cover object-center select-none pointer-events-none"
          draggable={false}
        />
      </div>

      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] font-display font-bold uppercase tracking-wide text-[#7B583E]">
            {card.undone ? 'Acción deshecha' : `${OP_LABELS[card.operation]} · ${kindLabel}`}
          </span>
          {!card.undone && card.completed && card.operation !== 'deleted' && (
            <CheckCircle2 className="w-3 h-3 text-[#3C6E29]" />
          )}
        </div>

        <p
          className={`text-xs font-display font-bold leading-snug text-[#4A2E1B] break-words ${
            card.undone || card.operation === 'deleted' || card.completed ? 'line-through opacity-75' : ''
          }`}
        >
          {card.title}
        </p>

        <div className="flex flex-wrap items-center gap-1 text-[10px] text-[#7B583E]">
          {(dateLabel || timeLabel) && (
            <span className="inline-flex items-center gap-0.5 font-semibold text-[#4A2E1B]">
              <Clock className="w-2.5 h-2.5 text-[#B85B14]" />
              {dateLabel}
              {dateLabel && timeLabel ? ' · ' : ''}
              {timeLabel}
            </span>
          )}
          <span className={`px-1.5 py-0.5 rounded-full font-bold ${catMeta.bg} ${catMeta.text}`}>
            {catMeta.label}
          </span>
          {card.priority === 'alta' && (
            <span className={`px-1.5 py-0.5 rounded-full border font-bold ${prioMeta.badge}`}>
              Alta
            </span>
          )}
        </div>

        {card.undone ? (
          <div className="inline-flex items-center gap-1 text-[10px] font-bold text-[#7B583E] pt-0.5">
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Cambio revertido</span>
          </div>
        ) : (
          (canEdit || canUndo) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => onEditAgendaItem?.(card.itemId)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#4A2E1B]/40 bg-[#FCE79C] hover:bg-[#F6D55C] px-2 py-0.5 text-[10px] font-display font-bold text-[#4A2E1B] cursor-pointer transition-colors"
                >
                  <Pencil className="w-2.5 h-2.5" />
                  <span>Editar</span>
                </button>
              )}
              {canUndo && (
                <button
                  type="button"
                  disabled={undoing}
                  onClick={() => void handleUndo()}
                  className="inline-flex items-center gap-1 rounded-full border border-[#4A2E1B]/30 bg-[#FFFDF7] hover:bg-[#FAD3CB]/60 px-2 py-0.5 text-[10px] font-display font-bold text-[#7B583E] hover:text-[#4A2E1B] cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {undoing ? (
                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                  ) : (
                    <Undo2 className="w-2.5 h-2.5" />
                  )}
                  <span>Deshacer</span>
                </button>
              )}
            </div>
          )
        )}
      </div>
    </div>
  );
}
