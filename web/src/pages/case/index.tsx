import { useEffect, type ReactNode } from "react";
import { Image } from "antd";
import { ArrowRight, Check, Copy, X } from "lucide-react";
import { Link } from "react-router-dom";

import { useCopyText } from "@/hooks/use-copy-text";
import { useSession } from "@/hooks/use-session";
import { cn } from "@/lib/utils";

import { PROMPTS, STYLE } from "./prompts";
import { imageUrl, Pic, slides } from "./slides";

const SUNBURST = "gpt-image-2.6-sunburst";
const GPT_IMAGE_2 = "gpt-image-2";

// 答辩 PPT 第 7 页的排版，只画灰条不写字：[左, 上, 宽, 高]，都是百分比。
const oldSlide = [
    [5, 5, 30, 4.5],
    [7, 20, 14, 3.4],
    [7, 27, 39, 2],
    [7, 31, 39, 2],
    [7, 35, 30, 2],
    [7, 40, 5, 2.4],
    [14, 40, 27, 2],
    [7, 53, 12, 3.4],
    [7, 60, 39, 2],
    [7, 64, 19, 2],
    [7, 70, 5, 2.4],
    [14, 70, 15, 2],
    [7, 75, 5, 2.4],
    [14, 75, 15, 2],
    [52, 20, 12, 3.4],
    [52, 27, 42, 2],
    [52, 31, 42, 2],
    [52, 35, 36, 2],
    [52, 43, 9, 2.6],
    [63, 43, 28, 2],
    [52, 53, 9, 2.6],
    [63, 53, 29, 2],
    [63, 57, 13, 2],
    [52, 65, 9, 2.6],
    [63, 65, 29, 2],
    [52, 76, 38, 2],
];

const legend = [
    { image: "legend-member", name: "圆形平台", text: "成员：企业、高校、科研院所" },
    { image: "legend-hub", name: "最大的平台", text: "枢纽：龙头企业或核心学研机构" },
    { image: "legend-bridge", name: "亮着灯的桥", text: "合作关系，正常进行" },
    { image: "legend-broken", name: "熄灯、断开的桥", text: "受到冲击，合作中断" },
    { image: "legend-new-bridge", name: "新搭的桥", text: "原来的成员之间新建合作" },
    { image: "legend-new-member", name: "新的平台", text: "新伙伴加入" },
];

type Figure = { name: string; how: string; model: string; prompt: string; note?: string; draft?: string };

const pages: { name: string; source: string; point: string; talk: string; figures: Figure[]; extra?: ReactNode }[] = [
    {
        name: "选题背景",
        source: "核心成员一旦受阻，损失便可能沿合作关系传导，削弱联合体的整体功能。",
        point: "走的是一个成员，停下来的可能是整个项目。",
        talk: "大家围着同一台设备攻关，每家负责一块。最关键的那个工位突然空了，其他人还能不能接着干？",
        figures: [
            { name: "图 1-1　平时", how: "新画", model: SUNBURST, prompt: PROMPTS.hall },
            { name: "图 1-2　关键成员退出", how: "在图 1-1 上局部编辑，只圈总控制台", model: GPT_IMAGE_2, prompt: PROMPTS.hallEmpty, note: "一次就成。除了总控制台，其他工位和人物都没动，两张放在一起，听众一眼就能看出少了谁。" },
        ],
    },
    {
        name: "创新联合体",
        source: "围绕关键核心技术领域，以龙头企业或核心学研机构为枢纽，由企业、高校和科研院所通过联合研发、技术转移等关系联结而成的合作网络。",
        point: "它不是一家单位，是一张有中心的合作网。",
        talk: "每座平台是一家单位，桥是合作关系，中间最大的是枢纽。灯亮着，说明合作在进行。",
        figures: [{ name: "图 2　底图", how: "新画，第 3、4 页都从它改", model: SUNBURST, prompt: PROMPTS.network, note: "我要的是外围三座桥，它画了四座。不影响意思，就留下了，后面的描述都按四座写。" }],
    },
    {
        name: "系统韧性",
        source: "创新联合体受到冲击时抵御功能损失、恢复合作活动、调整合作结构的能力，包括抵御、恢复和适应三个维度。",
        point: "韧性不是不受伤，而是没有全垮、能接上、还能换一种结构。",
        talk: "枢纽停摆后，先看有多少合作没断，这是抵御；再看合作能不能接上，这是恢复；最后看结构会不会调整，这是适应。",
        figures: [
            { name: "图 3-1　抵御", how: "在图 2 上局部编辑，圈中央平台和六座主桥", model: GPT_IMAGE_2, prompt: PROMPTS.resist, note: "返工最多的一张，过程单独写在下面。" },
            { name: "图 3-2　恢复", how: "在图 3-1 上局部编辑，圈外围的两处空隙", model: GPT_IMAGE_2, prompt: PROMPTS.recover, draft: "draft-joint", note: "第一版有座新桥，接到平台的那一端糊成一片。我只圈接口，又补了一次。" },
            {
                name: "图 3-3　适应",
                how: "在图 3-2 上局部编辑，圈左下角、右下角和中央大楼",
                model: GPT_IMAGE_2,
                prompt: PROMPTS.adapt,
                draft: "draft-no-bridge",
                note: "第一版新平台是孤岛：桥画到了圈外，被换回了原图。后来把中间那段空隙也圈进去，桥才接上。",
            },
        ],
        extra: <Rework />,
    },
    {
        name: "研究问题",
        source: "常态下避免过度依赖单一伙伴、保留可替代伙伴，冲击到来时才能少受损、快恢复。",
        point: "冲击一样，结构不同，结果可能完全不同。",
        talk: "上面一行，所有合作都经过枢纽，枢纽一停就全停；下面一行，成员之间也有合作，停一个还能转。这是我的研究假设，后面要用数据检验。",
        figures: [
            { name: "图 4-1　过度依赖，冲击前", how: "在图 2 上局部编辑，圈外围四座桥", model: GPT_IMAGE_2, prompt: PROMPTS.hubOnly, draft: "draft-shadow", note: "第一版桥去掉了，地上还留着四道桥影，像没擦干净。我只圈桥影，又改了一次。" },
            { name: "图 4-2　过度依赖，冲击后", how: "把图 4-1 当参考图，整张重画", model: GPT_IMAGE_2, prompt: PROMPTS.hubOnlyDown, note: "七座平台都要变，圈选反而麻烦，所以整张重画。描述里写明位置、建筑和视角都跟参考图一致。" },
        ],
        extra: (
            <p className="!mt-4 !mb-0 text-sm leading-7 text-stone-600 dark:text-stone-400">
                相关的经典研究是 Uzzi（1997）：合作关系嵌得过深，企业反而
                <a
                    href="https://www.kellogg.northwestern.edu/academics-research/research/detail/1997/social-structure-and-competition-in-interfirm-networks-the-paradox"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-violet-600 underline underline-offset-4 dark:text-violet-400"
                >
                    更容易受外部冲击
                </a>
                。
            </p>
        ),
    },
    {
        name: "研究用途",
        source: "识别受冲击影响大、恢复慢的创新联合体和薄弱环节，从培育替代伙伴、避免合作过度集中、引导“抱团”方向等方面提出精准式政策建议。",
        point: "研究做完以后，园区和企业能拿它做什么。",
        talk: "如果指标成立，园区可以提前看到哪个联合体太依赖一家单位，企业也能查自己的合作结构。现在还没有这个工具，这是原型。",
        figures: [
            { name: "图 5-1　园区用的看板", how: "新画", model: SUNBURST, prompt: PROMPTS.board, note: "中文一次全对。我没让它画具体数字，免得被当成研究结果。" },
            { name: "图 5-2　企业用的体检卡", how: "新画，9:16", model: SUNBURST, prompt: PROMPTS.phone },
        ],
    },
];

const rework = [
    { image: "draft-spill", title: "没圈的地方也变了", text: "我只圈了中央平台和主桥，外围却跟着熄灯，看起来像全部停摆，和「没有全垮」正好相反。", fix: "改网站：出图后，没圈的地方自动换回原图。" },
    { image: "draft-wide", title: "圈得太宽", text: "外围不再跟着变，但笔刷蹭到了两栋楼，窗户灭了一块。", fix: "换细笔刷，只圈桥面。" },
    { image: "draft-one-left", title: "漏了一座桥", text: "楼没事了，五座桥却只断了四座，左下那座还连着。", fix: "不重来，只圈这一座再改一次。" },
    { image: "resist", title: "定稿", text: "五座桥断开，一座变暗，外围六座平台都亮着灯。" },
];

const steps = [
    { title: "先找讲不清的那一页", text: "字最多、自己讲着最卡的那页，往往最该配图。" },
    { title: "写一句「听众要明白什么」", text: "写不出来就先别画，画出来也不知道对不对。" },
    { title: "把抽象词换成看得见的东西", text: "成员换成平台，合作换成桥。图例定下来，后面几页都不再变。" },
    { title: "先画底图，后面都从它改", text: "位置和视角不变，听众才看得出前后差在哪。" },
    { title: "文字、箭头和数字自己加", text: "最后查三样：数量对不对，有没有错字，会不会被当成真实数据。" },
];

const sections = [["start", "起点"], ["legend", "先定图例"], ...pages.map((page, index) => [`page-${index + 1}`, `第 ${index + 1} 页　${page.name}`]), ["method", "五步做法"], ["canvas", "示例画布"]];

const cardClass = "rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900";
const mutedClass = "text-sm leading-7 text-stone-600 dark:text-stone-400";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
    return (
        <section id={id} className="scroll-mt-6">
            <h2 className="!mb-5 text-2xl !font-semibold text-stone-950 dark:text-stone-50">{title}</h2>
            {children}
        </section>
    );
}

function Prompt({ text }: { text: string }) {
    const copyText = useCopyText();
    return (
        <div className="mt-2 flex items-start gap-3 rounded-lg bg-stone-100 px-3 py-2.5 text-[13px] leading-6 text-stone-600 dark:bg-stone-900 dark:text-stone-400">
            <span className="min-w-0 flex-1">
                {text.length > STYLE.length && text.startsWith(STYLE) ? (
                    <>
                        <b className="text-stone-900 dark:text-stone-200">统一画风 + </b>
                        {text.slice(STYLE.length)}
                    </>
                ) : (
                    text
                )}
            </span>
            <button type="button" onClick={() => copyText(text, "画面描述已复制")} className="mt-1 shrink-0 opacity-60 transition hover:opacity-100" aria-label="复制画面描述" title="复制画面描述">
                <Copy className="size-4" />
            </button>
        </div>
    );
}

function Rework() {
    return (
        <div className={cn(cardClass, "mt-6 p-5")}>
            <h3 className="!mb-2 text-lg !font-semibold">「抵御」这张，第五次才定稿</h3>
            <p className={cn(mutedClass, "!mb-4")}>
                第一次用 {SUNBURST}，直接报错：它不支持局部编辑。换成 {GPT_IMAGE_2} 以后，又改了四版。
            </p>
            <div className="grid gap-5 sm:grid-cols-2">
                {rework.map((item, index) => (
                    <div key={item.image}>
                        <Pic name={item.image} alt={`抵御第 ${index + 1} 版：${item.title}`} className="aspect-video overflow-hidden rounded-lg" />
                        <div className="mt-3 text-sm font-semibold">
                            第 {index + 1} 版　{item.title}
                        </div>
                        <div className={cn(mutedClass, "mt-1")}>{item.text}</div>
                        {item.fix ? (
                            <div className="mt-1 flex items-start gap-1.5 text-sm leading-7 text-violet-700 dark:text-violet-300">
                                <ArrowRight className="mt-1.5 size-4 shrink-0" />
                                {item.fix}
                            </div>
                        ) : null}
                    </div>
                ))}
            </div>
            <p className={cn(mutedClass, "!mt-5 !mb-0")}>第 1 版其实是网站的问题：模型每次都会把整张图重画一遍，圈选对它只是提示。所以我改了两处：没圈的地方自动换回原图；不支持局部编辑的模型，不再出现在列表里。</p>
        </div>
    );
}

export default function CasePage() {
    const role = useSession().data?.role;

    // 和使用指南一样：直接打开 /case#page-3 时，要等内容渲染完再滚过去。
    useEffect(() => {
        const id = decodeURIComponent(window.location.hash.slice(1));
        if (id) document.getElementById(id)?.scrollIntoView();
    }, []);

    // 示例画布只有体验账号和管理员取得到，普通成员不显示按钮；本地没有会话接口，先进画布库。
    const canvasLink = (className: string) =>
        role === "user" ? null : (
            <Link to={role ? "/canvas?mode=demo" : "/canvas"} className={cn("inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-medium transition", className)}>
                打开示例画布
                <ArrowRight className="size-4" />
            </Link>
        );

    return (
        <div className="thin-scrollbar h-full overflow-y-auto scroll-smooth bg-stone-50 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
            <Image.PreviewGroup>
                <div className="mx-auto max-w-6xl px-4 py-8 lg:px-8">
                    <header className="relative overflow-hidden rounded-2xl bg-[#f6e9e5] text-[#1c2a3a]">
                        <img
                            src={imageUrl("cover")}
                            alt="两座亮着灯的平台之间，一座新桥正在合龙，远处的中央大楼已经熄灯"
                            className="aspect-video w-full object-cover object-right lg:absolute lg:inset-y-0 lg:right-0 lg:aspect-auto lg:h-full lg:w-[64%] lg:[mask-image:linear-gradient(to_right,transparent,black_16%)]"
                        />
                        <div className="relative flex flex-col items-start gap-5 p-6 lg:w-[22rem] lg:py-12 lg:pr-0 lg:pl-10 xl:w-[30rem] xl:py-16">
                            <div className="text-sm font-medium text-[#2f66c4]">科研汇报案例</div>
                            <h1 className="!mb-0 text-2xl leading-snug !font-semibold lg:text-[1.7rem] xl:text-4xl xl:leading-snug">
                                一个关键伙伴突然退出，
                                <br />
                                联合攻关还能继续吗？
                            </h1>
                            <div className="text-[15px] leading-7 text-[#1c2a3a]/80 xl:max-w-[25rem]">这是我硕士课题要回答的问题。我把开题汇报里最难讲的五个地方挑出来，重新做成五页带图的幻灯片。汇报原文、画面描述和改坏的初稿，都在这一页。</div>
                            <div className="flex flex-wrap gap-3">
                                <a href="#page-3" className="inline-flex items-center rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-sm font-medium !text-white transition hover:from-violet-500 hover:to-indigo-500">
                                    看第 3 页怎么画出来的
                                </a>
                                {canvasLink("border border-[#1c2a3a]/25 bg-white/60 !text-[#1c2a3a] hover:bg-white")}
                            </div>
                            <div className="text-xs text-[#1c2a3a]/60">产学研合作 · 硕士开题汇报 · 5 页 10 张图</div>
                        </div>
                    </header>

                    <div className="mt-12 flex gap-10">
                        <nav className="sticky top-8 hidden h-fit w-52 shrink-0 lg:block">
                            <div className="mb-3 px-2 text-xs font-medium text-stone-500 dark:text-stone-400">目录</div>
                            <ul className="space-y-0.5 text-sm">
                                {sections.map(([id, title]) => (
                                    <li key={id}>
                                        <a href={`#${id}`} className="block rounded-md px-2 py-1.5 text-stone-600 transition hover:bg-stone-100 hover:text-stone-950 dark:text-stone-400 dark:hover:bg-stone-900 dark:hover:text-white">
                                            {title}
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        </nav>

                        <article className="min-w-0 flex-1 space-y-16">
                            <Section id="start" title="起点：一页 324 个字的 PPT">
                                <div className="grid items-center gap-6 sm:grid-cols-2">
                                    <figure className="!m-0">
                                        <div className="relative aspect-video overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-stone-800" aria-hidden="true">
                                            {oldSlide.map(([left, top, width, height]) => (
                                                <span key={`${left}-${top}`} className={cn("absolute rounded-sm", height > 3 ? "bg-stone-400" : "bg-stone-200")} style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }} />
                                            ))}
                                        </div>
                                        <figcaption className="mt-2 text-xs text-stone-500">答辩时的第 7 页，这里只画出排版</figcaption>
                                    </figure>
                                    <div className="space-y-3 leading-7 text-stone-700 dark:text-stone-300">
                                        <div>开题答辩时，讲核心概念的那一页有 324 个字，要讲清三个抽象概念，发言稿只留了 37 秒。照着念都要一分多钟，听众更来不及看。</div>
                                        <div>字再删也还是抽象。所以我想换成图：一眼看懂谁和谁在合作，断了哪里，又接上了哪里。</div>
                                    </div>
                                </div>
                                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                                    <div className={cn(cardClass, "p-5")}>
                                        <div className="mb-2 flex items-center gap-2 font-semibold">
                                            <Check className="size-4 text-emerald-600" />
                                            交给 AI 画
                                        </div>
                                        <ul className={cn(mutedClass, "!mb-0 list-disc pl-5")}>
                                            <li>抽象概念：系统韧性、过度依赖</li>
                                            <li>没法拍的场景：关键成员突然退出</li>
                                            <li>还没做出来的东西：看板、手机页面</li>
                                        </ul>
                                    </div>
                                    <div className={cn(cardClass, "p-5")}>
                                        <div className="mb-2 flex items-center gap-2 font-semibold">
                                            <X className="size-4 text-rose-600" />
                                            还是自己做
                                        </div>
                                        <ul className={cn(mutedClass, "!mb-0 list-disc pl-5")}>
                                            <li>研究模型图、技术路线图：箭头关系它画不准</li>
                                            <li>样本分布、回归结果：它会编数字</li>
                                            <li>图上的文字标注：要能随时改</li>
                                        </ul>
                                    </div>
                                </div>
                            </Section>

                            <Section id="legend" title="先定图例：图里的东西代表什么">
                                <p className={cn(mutedClass, "!mb-5")}>第 2 到 4 页共用这一套。听众看懂一张，后面就都能看懂。</p>
                                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                                    {legend.map((item) => (
                                        <div key={item.image} className={cn(cardClass, "overflow-hidden")}>
                                            <img src={imageUrl(item.image)} alt={item.name} loading="lazy" className="aspect-[3/2] w-full object-cover" />
                                            <div className="px-3 py-2.5">
                                                <div className="text-sm font-semibold">{item.name}</div>
                                                <div className="mt-0.5 text-xs leading-5 text-stone-500 dark:text-stone-400">{item.text}</div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                <div className="mt-6 text-sm font-semibold">统一画风</div>
                                <div className={mutedClass}>第 1、2 页新画的图，画面描述前面都加这一段，几页放在一起才像一套。</div>
                                <Prompt text={STYLE} />
                            </Section>

                            {pages.map((page, index) => {
                                const Slide = slides[index];
                                return (
                                    <Section key={page.name} id={`page-${index + 1}`} title={`第 ${index + 1} 页　${page.name}`}>
                                        <Slide />
                                        <dl className="!mt-6 !mb-0 grid gap-x-8 gap-y-5 md:grid-cols-3">
                                            {[
                                                ["汇报原文", page.source],
                                                ["听众要明白什么", page.point],
                                                ["我会这么讲", page.talk],
                                            ].map(([label, text]) => (
                                                <div key={label}>
                                                    <dt className="mb-1 text-xs font-medium text-stone-500 dark:text-stone-400">{label}</dt>
                                                    <dd className="m-0 text-sm leading-7 text-stone-800 dark:text-stone-200">{text}</dd>
                                                </div>
                                            ))}
                                        </dl>
                                        <div className="mt-6 divide-y divide-stone-200 border-y border-stone-200 dark:divide-stone-800 dark:border-stone-800">
                                            {page.figures.map((figure) => (
                                                <div key={figure.name} className="py-5">
                                                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                                                        <b className="text-stone-950 dark:text-stone-50">{figure.name}</b>
                                                        <span className="text-stone-600 dark:text-stone-400">{figure.how}</span>
                                                        <code className="text-xs text-stone-500">{figure.model}</code>
                                                    </div>
                                                    <Prompt text={figure.prompt} />
                                                    {figure.note ? (
                                                        <div className="mt-3 flex items-start gap-4">
                                                            {figure.draft ? <Pic name={figure.draft} alt={`${figure.name} 的第一版`} className="w-36 shrink-0 overflow-hidden rounded-md sm:w-44" /> : null}
                                                            <div className={mutedClass}>{figure.note}</div>
                                                        </div>
                                                    ) : null}
                                                </div>
                                            ))}
                                        </div>
                                        {page.extra}
                                    </Section>
                                );
                            })}

                            <Section id="method" title="换一个课题，也是这五步">
                                <ol className="!mb-0 flex list-none flex-col gap-5 p-0">
                                    {steps.map((step, index) => (
                                        <li key={step.title} className="flex gap-4">
                                            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-violet-100 text-sm font-semibold text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">{index + 1}</span>
                                            <div>
                                                <div className="leading-8 font-semibold">{step.title}</div>
                                                <div className={mutedClass}>{step.text}</div>
                                            </div>
                                        </li>
                                    ))}
                                </ol>
                            </Section>

                            <Section id="canvas" title="完整出图流程在示例画布里">
                                <div className={cn(cardClass, "p-6")}>
                                    <div className="leading-7 text-stone-700 dark:text-stone-300">
                                        画布名称是<b className="text-stone-950 dark:text-stone-50">「示例：创新联合体韧性汇报」</b>。从左往右就是出图的顺序：汇报原文、画面描述、初稿、定稿。6
                                        张废稿都留着，图下面写了为什么不用。你可以直接接着改，改坏了也不影响原来那份。建议用电脑打开。
                                    </div>
                                    <div className="mt-5">{canvasLink("bg-gradient-to-r from-violet-600 to-indigo-600 !text-white hover:from-violet-500 hover:to-indigo-500")}</div>
                                </div>
                                <div className="mt-6 space-y-1 text-xs leading-6 text-stone-500">
                                    <div>图都是示意，不是实证结果。论文还没有发表，这里只讲概念，不涉及研究设计和数据。</div>
                                    <div>从汇报原文到画面描述，目前还要自己写，这是我下一步最想解决的。</div>
                                </div>
                            </Section>
                        </article>
                    </div>
                </div>
            </Image.PreviewGroup>
        </div>
    );
}
