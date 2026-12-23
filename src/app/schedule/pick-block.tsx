"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { CrewPicker } from "@/components/crew-picker";
import { loadCrewPicker, type CrewPickerData } from "./picker-actions";

/**
 * A shift block on the Positions view that opens that position's crew picker
 * (Who is working / Available) right on the schedule, instead of going to the
 * game page and pressing Select crew (Jake, 2026-10-13).
 */
export function PickBlock({
  eventId,
  positionId,
  className,
  title,
  children,
}: {
  eventId: number;
  positionId: number;
  className: string;
  title: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [data, setData] = useState<CrewPickerData | null>(null);
  const [round, setRound] = useState(0);
  const [pending, start] = useTransition();
  return (
    <>
      <button
        type="button"
        title={title}
        aria-busy={pending}
        className={`text-left ${className} ${pending ? "cursor-wait opacity-60" : ""}`}
        onClick={() =>
          start(async () => {
            const loaded = await loadCrewPicker(eventId, positionId);
            if (!loaded) return router.push(`/events/${eventId}`);
            setRound((r) => r + 1);
            setData(loaded);
          })
        }
      >
        {children}
      </button>
      {data && (
        <CrewPicker
          key={round}
          eventId={data.eventId}
          positionId={data.positionId}
          positionName={data.positionName}
          gameTitle={data.title}
          needed={data.needed}
          eligible={data.eligible}
          late={data.late}
          onShow={data.onShow}
          leftOut={data.leftOut}
          assignedIds={data.assignedIds}
          seen={data.seen}
          openCount={data.openCount}
          hours={data.hours}
          canPublish={data.canPublish}
          callTime={data.callTime}
          endTime={data.endTime}
          autoOpen
          onClose={() => setData(null)}
        />
      )}
    </>
  );
}
