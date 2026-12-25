import { useEffect, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import guide from "./guide.md?raw";

// 目录只列二级标题。标题文字本身就是锚点 id，以后参数面板旁的问号可以直接链到 /guide#背景 这样的位置。
const sections = Array.from(guide.matchAll(/^## (.+)$/gm), (match) => match[1].trim());

function textOf(node: ReactNode): string {
    if (typeof node === "string" || typeof node === "number") return String(node);
    return Array.isArray(node) ? node.map(textOf).join("") : "";
}

const components: Components = {
    h1: ({ children }) => <h1 className="mb-4 text-3xl font-semibold text-stone-950 dark:text-stone-50">{children}</h1>,
    h2: ({ children }) => (
        <h2 id={textOf(children)} className="mt-12 mb-4 scroll-mt-6 border-b border-stone-200 pb-2 text-2xl font-semibold text-stone-950 dark:border-stone-800 dark:text-stone-50">
            {children}
        </h2>
    ),
    h3: ({ children }) => (
        <h3 id={textOf(children)} className="mt-8 mb-3 scroll-mt-6 text-lg font-semibold text-stone-950 dark:text-stone-50">
            {children}
        </h3>
    ),
    p: ({ children }) => <p className="my-3 leading-7 text-stone-700 dark:text-stone-300">{children}</p>,
    ul: ({ children }) => <ul className="my-3 list-disc space-y-1.5 pl-6 leading-7 text-stone-700 dark:text-stone-300">{children}</ul>,
    ol: ({ children }) => <ol className="my-3 list-decimal space-y-1.5 pl-6 leading-7 text-stone-700 dark:text-stone-300">{children}</ol>,
    strong: ({ children }) => <strong className="font-semibold text-stone-950 dark:text-stone-50">{children}</strong>,
    code: ({ children }) => <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[0.9em] dark:bg-stone-800">{children}</code>,
    blockquote: ({ children }) => <blockquote className="my-4 rounded-lg border-l-4 border-stone-300 bg-stone-100 px-4 py-1 dark:border-stone-700 dark:bg-stone-900">{children}</blockquote>,
    table: ({ children }) => (
        <div className="my-4 overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-800">
            <table className="w-full border-collapse text-sm">{children}</table>
        </div>
    ),
    th: ({ children }) => <th className="border-b border-stone-200 bg-stone-100 px-3 py-2 text-left font-semibold whitespace-nowrap dark:border-stone-800 dark:bg-stone-900">{children}</th>,
    td: ({ children }) => <td className="border-b border-stone-100 px-3 py-2 align-top text-stone-700 dark:border-stone-800 dark:text-stone-300">{children}</td>,
};

export default function GuidePage() {
    // 新标签页直接打开 /guide#某一节 时，浏览器滚动的那一刻内容还没渲染出来，要等渲染完再滚一次。
    useEffect(() => {
        const id = decodeURIComponent(window.location.hash.slice(1));
        if (id) document.getElementById(id)?.scrollIntoView();
    }, []);

    return (
        <div className="thin-scrollbar h-full overflow-y-auto bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
            <div className="mx-auto flex max-w-6xl gap-10 px-4 py-8 lg:px-8">
                <nav className="sticky top-8 hidden h-fit w-52 shrink-0 lg:block">
                    <div className="mb-3 px-2 text-xs font-medium text-stone-500 dark:text-stone-400">目录</div>
                    <ul className="space-y-0.5 text-sm">
                        {sections.map((section) => (
                            <li key={section}>
                                <a href={`#${section}`} className="block rounded-md px-2 py-1.5 text-stone-600 transition hover:bg-stone-100 hover:text-stone-950 dark:text-stone-400 dark:hover:bg-stone-900 dark:hover:text-white">
                                    {section}
                                </a>
                            </li>
                        ))}
                    </ul>
                </nav>
                <article className="min-w-0 max-w-3xl flex-1">
                    <Markdown remarkPlugins={[remarkGfm]} components={components}>
                        {guide}
                    </Markdown>
                </article>
            </div>
        </div>
    );
}
