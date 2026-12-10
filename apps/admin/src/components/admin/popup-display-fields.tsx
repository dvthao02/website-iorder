"use client";

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

import type { PopupDisplay } from "./use-popup-setting-editor";

type NumberField = "scrollPercent" | "delaySeconds" | "repeatDays";
export type DisplayField = keyof PopupDisplay;

function Choice({ checked, description, label, name, onChange, value }: { checked: boolean; description: string; label: string; name: string; onChange: () => void; value: string }) {
  return <label className={checked ? "admin-consult-popup__choice admin-consult-popup__choice--active" : "admin-consult-popup__choice"}>
    <input checked={checked} name={name} onChange={onChange} type="radio" value={value} />
    <span><strong>{label}</strong><small>{description}</small></span>
  </label>;
}

/** Thanh bật/tắt ở đầu màn; `id` nối mô tả với công tắc cho trình đọc màn hình. */
export function PopupStatusSwitch({ checked, description, disabled, id, label, onChange }: { checked: boolean; description: string; disabled: boolean; id: string; label: string; onChange: (enabled: boolean) => void }) {
  const descriptionId = `${id}-status-description`;
  return <div className="admin-consult-popup__statusbar" data-testid="feature-status">
    <div><strong>{label}</strong><span id={descriptionId}>{description}</span></div>
    <label className="admin-consult-popup__switch">
      <input aria-describedby={descriptionId} aria-label={`Bật ${label.toLocaleLowerCase("vi")}`} checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} type="checkbox" />
      <span aria-hidden="true" className="admin-consult-popup__switch-track"><span /></span>
      <span>{checked ? "Bật" : "Tắt"}</span>
    </label>
  </div>;
}

/**
 * Hai hộp tự hiện dùng chung một khung trang: nói rõ cho người vận hành biết hộp còn lại đang ra sao
 * và điều gì xảy ra khi cả hai cùng bật, để họ không phải thử trên website thật.
 */
export function PopupSiblingNote({ siblingEnabled, siblingHref, siblingLabel, thisEnabled }: { siblingEnabled: boolean; siblingHref: string; siblingLabel: string; thisEnabled: boolean }) {
  const both = siblingEnabled && thisEnabled;
  return <p className="admin-consult-popup__sibling" data-testid="popup-sibling-note">
    <strong>{siblingLabel} đang {siblingEnabled ? "bật" : "tắt"}.</strong>{" "}
    {both ? "Mỗi lượt xem trang chỉ hiện một hộp: hộp nào đủ điều kiện trước sẽ hiện, nếu đến cùng lúc thì quảng cáo hiện trước." : "Hai hộp có lịch hiển thị riêng, đổi bên này không ảnh hưởng bên kia."}{" "}
    <Link href={siblingHref}>Mở {siblingLabel.toLocaleLowerCase("vi")}</Link>
  </p>;
}

type DisplayValidation = {
  props: (field: DisplayField) => { id: string; "aria-invalid": boolean | undefined; "aria-describedby": string | undefined };
  message: (field: DisplayField) => ReactNode;
};

type TimingQuestion = { key: NumberField; question: string; unit: string; min: number; max: number; sliderMax: number; startLabel: string; endLabel: string };

// `sliderMax` là mức hay dùng nhất trên thanh kéo; ô số bên cạnh vẫn nhận tới `max`.
const timingQuestions: TimingQuestion[] = [
  { key: "scrollPercent", question: "Khách cuộn tới đâu thì hiện?", unit: "% trang", min: 30, max: 100, sliderMax: 100, startLabel: "30%", endLabel: "Cuối trang" },
  { key: "delaySeconds", question: "Chờ bao lâu sau khi mở trang?", unit: "giây", min: 0, max: 300, sliderMax: 60, startLabel: "Không chờ", endLabel: "60 giây" },
  { key: "repeatDays", question: "Khách đóng rồi, khi nào hiện lại?", unit: "ngày", min: 0, max: 365, sliderMax: 30, startLabel: "Lần vào sau", endLabel: "30 ngày" },
];

/** Hình trang web thu nhỏ với vạch đánh dấu chỗ hộp hiện ra, kèm một câu nói lại toàn bộ lịch hiện. */
function TimingDemo({ value: { scrollPercent, delaySeconds, repeatDays } }: { value: PopupDisplay }) {
  const complete = [scrollPercent, delaySeconds, repeatDays].every(Number.isFinite);
  return <div className="admin-popup-demo">
    <div aria-hidden="true" className="admin-popup-demo__page">
      {Array.from({ length: 9 }, (_, index) => <i key={index} />)}
      {Number.isFinite(scrollPercent) ? <span className="admin-popup-demo__line" style={{ top: `${Math.min(100, Math.max(0, scrollPercent))}%` }} /> : null}
    </div>
    <p aria-live="polite" className="admin-popup-demo__text">
      {complete
        ? <>Hộp hiện ra khi khách cuộn tới <strong>{scrollPercent}% trang</strong>{delaySeconds > 0 ? <> và đã ở lại <strong>{delaySeconds} giây</strong></> : null}. Khách đóng đi thì <strong>{repeatDays > 0 ? `sau ${repeatDays} ngày` : "đến lần vào website sau"}</strong> mới hiện lại.</>
        : "Điền đủ ba mục dưới đây để xem hộp sẽ hiện thế nào."}
    </p>
  </div>;
}

/** Một câu hỏi: kéo thanh để chọn nhanh, hoặc gõ số chính xác vào ô bên cạnh. */
function TimingSlider({ field, onChange, validation, value }: { field: TimingQuestion; onChange: (value: number) => void; validation: DisplayValidation; value: number }) {
  const inputProps = validation.props(field.key);
  const position = Number.isFinite(value) ? Math.min(field.sliderMax, Math.max(field.min, value)) : field.min;
  const filled = `${((position - field.min) / (field.sliderMax - field.min)) * 100}%`;
  return <div className="admin-popup-slider">
    <div className="admin-popup-slider__head">
      <label className="admin-consult-popup__field-label" htmlFor={inputProps.id}>{field.question}</label>
      <span className="admin-popup-slider__exact">
        <input {...inputProps} max={field.max} min={field.min} onChange={(event) => onChange(event.currentTarget.valueAsNumber)} type="number" value={Number.isFinite(value) ? value : ""} />
        <span>{field.unit}</span>
      </span>
    </div>
    <input aria-label={`Kéo để chọn: ${field.question}`} aria-valuetext={`${Number.isFinite(value) ? value : position} ${field.unit}`} className="admin-popup-slider__range" max={field.sliderMax} min={field.min} onChange={(event) => onChange(event.currentTarget.valueAsNumber)} style={{ "--filled": filled } as CSSProperties} type="range" value={position} />
    <div aria-hidden="true" className="admin-popup-slider__ends"><span>{field.startLabel}</span><span>{field.endLabel}</span></div>
    {validation.message(field.key)}
  </div>;
}

/** Trang hiển thị + thời điểm/tần suất: phần cấu hình lịch hiện giống hệt nhau ở cả hai hộp. */
export function PopupDisplayFields({ name, onChange, validation, value }: {
  name: string;
  onChange: (key: DisplayField, value: PopupDisplay[DisplayField]) => void;
  validation: DisplayValidation;
  value: PopupDisplay;
}) {
  return <>
    <fieldset {...validation.props("scope")} className="admin-consult-popup__choice-field">
      <legend>Trang hiển thị</legend>
      <div className="admin-consult-popup__choices admin-consult-popup__choices--compact">
        <Choice checked={value.scope === "all"} description="Không hiện ở trang Liên hệ, bản xem trước và trình dựng trang." label="Mọi trang phù hợp" name={`${name}-scope`} onChange={() => onChange("scope", "all")} value="all" />
        <Choice checked={value.scope === "home"} description="Chỉ xuất hiện khi khách đang ở trang chủ." label="Chỉ trang chủ" name={`${name}-scope`} onChange={() => onChange("scope", "home")} value="home" />
      </div>
      {validation.message("scope")}
    </fieldset>
    <TimingDemo value={value} />
    {timingQuestions.map((field) => <TimingSlider field={field} key={field.key} onChange={(next) => onChange(field.key, next)} validation={validation} value={value[field.key]} />)}
  </>;
}
