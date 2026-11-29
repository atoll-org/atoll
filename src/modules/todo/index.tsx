import { useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

import { CheckIcon, CloseIcon, TodoIcon } from "../../components/icons";
import { unfinishedCount } from "../../lib/todoStore";
import { useAtollTodo } from "../context";
import type { ModuleDefinition } from "../types";

/**
 * 待办面板（PRD §7.5.5）。
 *
 * 只有「输入框 + 平铺列表」两件事：不排序、不分组、不设截止日期（PRD §6.4）。
 * 列表顺序就是后端顺序，新增项由后端插到最前。
 */
function TodoPanel() {
  const { t } = useTranslation();
  const todo = useAtollTodo();
  const items = todo.state.items;
  const [draft, setDraft] = useState("");

  const submit = () => {
    const text = draft.trim();
    // 空白不发：后端也会拒，先拦一次省一趟 IPC
    if (!text) {
      return;
    }
    void todo.add(text).then((accepted) => {
      if (!accepted) {
        return;
      }
      // 等 IPC 回来的这段时间用户可能又敲了字，只在内容还是刚提交的那段时清空
      setDraft((current) => (current === draft ? "" : current));
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // 中文输入法选词时的回车不算提交，否则「打一半字上屏」会变成两条待办
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className="todo">
      {/* PRD §3.4：输入框需要键盘焦点，宿主按焦点落点临时撤销不可激活位 */}
      <input
        className="todo__input"
        type="text"
        value={draft}
        placeholder={t("todo.placeholder")}
        aria-label={t("todo.placeholder")}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={handleKeyDown}
      />

      {items.length === 0 ? (
        <div className="panel__empty">
          <TodoIcon size={24} />
          <span>{t("todo.empty")}</span>
        </div>
      ) : (
        <ul className="todo__list" aria-label={t("todo.label")}>
          {items.map((item) => (
            <li key={item.id} className="todo__row">
              <button
                type="button"
                role="checkbox"
                aria-checked={item.done}
                aria-label={item.text}
                className={`todo__check${item.done ? " todo__check--done" : ""}`}
                onClick={() => void todo.toggle(item.id)}
              >
                {item.done && <CheckIcon size={12} />}
              </button>

              <span
                className={`todo__text${item.done ? " todo__text--done" : ""}`}
              >
                {item.text}
              </span>

              <button
                type="button"
                className="todo__delete"
                aria-label={t("todo.remove")}
                onClick={() => void todo.remove(item.id)}
              >
                <CloseIcon size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * 紧凑态摘要（PRD §7.4）：`N 项待办` / `全部完成`。
 *
 * 一条都没有时什么都不显示，胶囊缩到最小宽度——和媒体无播放时的表现一致，
 * 比顶着一个「0 项待办」更像「此刻没有需要提醒的事」。
 */
function TodoSummary() {
  const { t } = useTranslation();
  const todo = useAtollTodo();
  const { items } = todo.state;

  if (items.length === 0) {
    return null;
  }

  const open = unfinishedCount(items);
  return (
    <span className="capsule__summary">
      {open === 0 ? t("todo.allDone") : t("todo.summary", { count: open })}
    </span>
  );
}

export const todoModule: ModuleDefinition = {
  id: "todo",
  name: { zh: "待办", en: "To-do" },
  icon: TodoIcon,
  accent: "--accent-todo",
  compactSummary: TodoSummary,
  component: TodoPanel,
  capabilities: ["todo.read", "todo.write", "window.resize"],
  expandedHeight: 300,
};
