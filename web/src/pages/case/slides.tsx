import { Fragment, type ReactNode } from "react";
import { Image } from "antd";
import { ArrowRight } from "lucide-react";

import { cn } from "@/lib/utils";

const files = import.meta.glob<string>("./images/*.webp", { eager: true, import: "default" });

export const imageUrl = (name: string) => files[`./images/${name}.webp`];

/** 案例里的图：点开看大图。preview.cover 关掉悬停时盖在图上的「预览」蒙层，不然标注会被挡住。 */
export function Pic({ name, alt, className }: { name: string; alt: string; className?: string }) {
    return <Image src={imageUrl(name)} alt={alt} loading="lazy" preview={{ cover: false }} rootClassName={cn("!block", className)} className="!block cursor-zoom-in" />;
}

/**
 * 五页幻灯片都是 HTML 排的，尺寸全用 cqw（卡片宽度的百分比），放大缩小版式不变，和一页 PPT 一样。
 * 底色取图片的底色，图放上去看不出边。文字和标注都不是 AI 画的。
 */
function Slide({ title, foot, bg = "#f7ece7", children }: { title: string; foot: string; bg?: string; children: ReactNode }) {
    return (
        <div className="@container overflow-hidden rounded-xl border border-stone-200 shadow-[0_24px_60px_-36px_rgba(28,42,58,0.55)] dark:border-stone-800">
            <div className="flex aspect-video flex-col px-[4cqw] pt-[3cqw] pb-[1.6cqw] text-[#1c2a3a]" style={{ background: bg }}>
                <div className="flex items-center gap-[1.2cqw] text-[3.1cqw] leading-none font-semibold">
                    <span className="h-[3cqw] w-[0.6cqw] rounded-full bg-[#2f66c4]" />
                    {title}
                </div>
                <div className="flex min-h-0 flex-1 flex-col justify-center">{children}</div>
                <div className="text-right text-[1.35cqw] leading-none text-[#1c2a3a]/50">{foot}</div>
            </div>
        </div>
    );
}

function SlideHall() {
    return (
        <Slide title="少了一个关键成员，会怎样？" foot="示意图" bg="#fdf4ec">
            <div className="grid grid-cols-2 gap-[2cqw]">
                <div>
                    <Pic name="hall" alt="联合研发大厅，五个工位围着一台设备协作" />
                    <div className="mt-[1.6cqw] text-center text-[2cqw] leading-tight">平时：各管一块，围着同一台设备攻关</div>
                </div>
                <div>
                    <div className="relative">
                        <Pic name="hall-empty" alt="同一间大厅，正前方的总控制台停用，椅子空着" />
                        <span className="pointer-events-none absolute top-[55%] left-[22%] h-[42%] w-[56%] rounded-[50%] border-[0.35cqw] border-dashed border-[#d64545]" />
                    </div>
                    <div className="mt-[1.6cqw] text-center text-[2cqw] leading-tight">
                        关键成员退出：<b className="text-[#d64545]">停下来的可能是整个项目</b>
                    </div>
                </div>
            </div>
            <div className="mt-[3cqw] flex items-center justify-center gap-[1.2cqw] text-[1.8cqw] leading-none">
                {["核心成员受阻", "损失沿合作关系传开", "联合体整体功能变弱"].map((text, index) => (
                    <Fragment key={text}>
                        {index ? <ArrowRight className="size-[2cqw] text-[#d64545]" /> : null}
                        <span className="rounded-full border border-[#d64545]/40 bg-white/70 px-[1.8cqw] py-[1cqw]">{text}</span>
                    </Fragment>
                ))}
            </div>
        </Slide>
    );
}

const networkLabels = [
    { text: "科研院所", at: "top-[5%] left-[59%]" },
    { text: "高校", at: "top-[17%] left-[84%]" },
    { text: "企业", at: "top-[60%] left-[88%]" },
    { text: "企业", at: "top-[86%] left-[62%]" },
    { text: "高校", at: "top-[62%] left-[4%]" },
    { text: "企业", at: "top-[23%] left-[8%]" },
];

function SlideNetwork() {
    const pill = "pointer-events-none absolute rounded-full px-[1.1cqw] py-[0.5cqw] text-[1.7cqw] leading-none whitespace-nowrap";
    return (
        <Slide title="创新联合体：一张有中心的合作网" foot="示意图">
            <div className="flex items-center gap-[2cqw]">
                <div className="w-[25cqw] shrink-0 space-y-[2cqw] text-[1.95cqw] leading-[1.65]">
                    <div>
                        <b className="text-[#2f66c4]">谁在里面</b>
                        <br />
                        企业、高校、科研院所
                    </div>
                    <div>
                        <b className="text-[#2f66c4]">谁在中间</b>
                        <br />
                        龙头企业或核心学研机构，当枢纽
                    </div>
                    <div>
                        <b className="text-[#2f66c4]">靠什么连着</b>
                        <br />
                        联合研发、技术转移等合作关系
                    </div>
                </div>
                <div className="relative flex-1">
                    <Pic name="network" alt="七座圆形平台用桥连起来，中间最大的是枢纽" />
                    {networkLabels.map((label) => (
                        <span key={label.at} className={cn(pill, label.at, "border border-[#1c2a3a]/20 bg-white/85")}>
                            {label.text}
                        </span>
                    ))}
                    <span className={cn(pill, "top-[57%] left-1/2 -translate-x-1/2 bg-[#2f66c4] font-semibold text-white")}>枢纽</span>
                    <span className={cn(pill, "top-[45%] left-[21.5%] bg-[#e8962e] text-white")}>合作关系</span>
                </div>
            </div>
        </Slide>
    );
}

const stages = [
    { name: "network", word: "冲击前", text: "合作都在进行" },
    { name: "resist", word: "抵御", text: "枢纽停了，没有全垮" },
    { name: "recover", word: "恢复", text: "原来的成员之间搭起新桥" },
    { name: "adapt", word: "适应", text: "新伙伴加入，不再只靠一个中心" },
];

function SlideResilience() {
    return (
        <Slide title="系统韧性：没有全垮、能接上、会调整" foot="示意，不是实证结果">
            <svg viewBox="0 0 920 150" className="w-full" aria-hidden="true">
                <line x1="20" y1="36" x2="900" y2="36" stroke="#1c2a3a" strokeOpacity="0.25" strokeWidth="1.5" strokeDasharray="6 6" />
                <path d="M20 36 H212 C250 36 262 128 343 128 C440 128 470 74 577 66 C690 58 720 42 811 40 H900" fill="none" stroke="#2f66c4" strokeWidth="4" strokeLinecap="round" />
                <path d="M222 6 l-10 16 h8 l-6 14" fill="none" stroke="#d64545" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
                <text x="236" y="20" fontSize="17" fill="#d64545">
                    外部冲击
                </text>
                <text x="20" y="62" fontSize="15" fill="#1c2a3a" fillOpacity="0.6">
                    合作活动
                </text>
                {[
                    [109, 36],
                    [343, 128],
                    [577, 66],
                    [811, 40],
                ].map(([x, y]) => (
                    <circle key={x} cx={x} cy={y} r="7" fill="#f7ece7" stroke="#2f66c4" strokeWidth="4" />
                ))}
            </svg>
            <div className="mt-[0.6cqw] grid grid-cols-4 gap-[1.6cqw] text-center">
                {stages.map((stage) => (
                    <div key={stage.name}>
                        <Pic name={stage.name} alt={`${stage.word}：${stage.text}`} className="[&_img]:aspect-[1.55] [&_img]:object-cover" />
                        <div className="mt-[0.9cqw] text-[2.3cqw] leading-tight font-semibold">{stage.word}</div>
                        <div className="mt-[0.4cqw] text-[1.5cqw] leading-snug text-[#1c2a3a]/70">{stage.text}</div>
                    </div>
                ))}
            </div>
        </Slide>
    );
}

const structures = [
    { word: "过度依赖一家", text: "合作都要经过枢纽", before: "hub-only", after: "hub-only-down", result: "枢纽一停，全都停了", bad: true },
    { word: "成员之间也有合作", text: "不全靠枢纽", before: "network", after: "resist", result: "枢纽停了，还能转", bad: false },
];

function SlideStructure() {
    return (
        <Slide title="同样的冲击，为什么有的停摆、有的还能转？" foot="研究假设，待检验">
            <div className="grid grid-cols-[17cqw_1fr_3cqw_1fr] items-center gap-x-[1.4cqw] gap-y-[0.8cqw]">
                <span />
                <span className="text-center text-[1.7cqw] leading-none text-[#1c2a3a]/60">冲击前</span>
                <span />
                <span className="text-center text-[1.7cqw] leading-none text-[#1c2a3a]/60">冲击后</span>
                {structures.map((row) => (
                    <div key={row.word} className="contents">
                        <div>
                            <div className="text-[2.1cqw] leading-tight font-semibold">{row.word}</div>
                            <div className="mt-[0.5cqw] text-[1.55cqw] leading-snug text-[#1c2a3a]/70">{row.text}</div>
                            <div className={cn("mt-[1cqw] text-[1.7cqw] leading-snug font-semibold", row.bad ? "text-[#d64545]" : "text-[#2f66c4]")}>{row.result}</div>
                        </div>
                        <Pic name={row.before} alt={`${row.word}，冲击前`} />
                        <ArrowRight className="mx-auto size-[2.6cqw] text-[#1c2a3a]/40" />
                        <Pic name={row.after} alt={`${row.word}，冲击后`} />
                    </div>
                ))}
            </div>
        </Slide>
    );
}

function SlidePrototype() {
    return (
        <Slide title="研究做完以后，能拿来做什么？" foot="概念原型，示例数据" bg="#ffffff">
            <div className="flex items-center justify-center gap-[4cqw] text-center text-[1.9cqw] leading-tight">
                <div className="w-[60cqw]">
                    <Pic name="board" alt="创新联合体韧性看板界面原型" className="overflow-hidden rounded-[0.8cqw] border border-stone-200" />
                    <div className="mt-[1.4cqw]">园区：提前看到哪个联合体太依赖一家单位</div>
                </div>
                <div className="w-[26cqw]">
                    <Pic name="phone" alt="合作伙伴体检手机界面原型" className="mx-auto w-[19cqw] overflow-hidden rounded-[1.4cqw] border border-stone-200" />
                    <div className="mt-[1.4cqw]">企业：查一查自己的合作结构</div>
                </div>
            </div>
        </Slide>
    );
}

export const slides = [SlideHall, SlideNetwork, SlideResilience, SlideStructure, SlidePrototype];
