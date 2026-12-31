// The class of each element: https://html.spec.whatwg.org/multipage/indices.html#element-interfaces, #dom-interface for the old tags, and the
// interfaces of https://svgwg.org/svg2-draft/ and https://drafts.fxtf.org/filter-effects-1/. Written down from there before Chrome was asked:
// test/fixtures/kinds/record-tags.mjs compares it. A tag that is not here has no known class, so a question about it is reported.

/** Each class with its tags, and the class that it comes from, if that is not HTMLElement. */
const HTML = `
HTMLElement: abbr address article aside b bdi bdo cite code dd dfn dt em figcaption figure footer header hgroup i kbd main mark nav noscript rp rt ruby s samp search section small strong sub summary sup u var wbr acronym basefont big center nobr noembed noframes plaintext rb rtc strike tt
HTMLAnchorElement: a
HTMLAreaElement: area
HTMLAudioElement < HTMLMediaElement: audio
HTMLBRElement: br
HTMLBaseElement: base
HTMLBodyElement: body
HTMLButtonElement: button
HTMLCanvasElement: canvas
HTMLDListElement: dl
HTMLDataElement: data
HTMLDataListElement: datalist
HTMLDetailsElement: details
HTMLDialogElement: dialog
HTMLDirectoryElement: dir
HTMLDivElement: div
HTMLEmbedElement: embed
HTMLFieldSetElement: fieldset
HTMLFontElement: font
HTMLFormElement: form
HTMLFrameElement: frame
HTMLFrameSetElement: frameset
HTMLHRElement: hr
HTMLHeadElement: head
HTMLHeadingElement: h1 h2 h3 h4 h5 h6
HTMLHtmlElement: html
HTMLIFrameElement: iframe
HTMLImageElement: img
HTMLInputElement: input
HTMLLIElement: li
HTMLLabelElement: label
HTMLLegendElement: legend
HTMLLinkElement: link
HTMLMapElement: map
HTMLMarqueeElement: marquee
HTMLMediaElement:
HTMLMenuElement: menu
HTMLMetaElement: meta
HTMLMeterElement: meter
HTMLModElement: del ins
HTMLOListElement: ol
HTMLObjectElement: object
HTMLOptGroupElement: optgroup
HTMLOptionElement: option
HTMLOutputElement: output
HTMLParagraphElement: p
HTMLParamElement: param
HTMLPictureElement: picture
HTMLPreElement: pre listing xmp
HTMLProgressElement: progress
HTMLQuoteElement: blockquote q
HTMLScriptElement: script
HTMLSelectElement: select
HTMLSlotElement: slot
HTMLSourceElement: source
HTMLSpanElement: span
HTMLStyleElement: style
HTMLTableCaptionElement: caption
HTMLTableCellElement: td th
HTMLTableColElement: col colgroup
HTMLTableElement: table
HTMLTableRowElement: tr
HTMLTableSectionElement: tbody tfoot thead
HTMLTemplateElement: template
HTMLTextAreaElement: textarea
HTMLTimeElement: time
HTMLTitleElement: title
HTMLTrackElement: track
HTMLUListElement: ul
HTMLUnknownElement: applet bgsound blink isindex keygen multicol nextid spacer
HTMLVideoElement < HTMLMediaElement: video`;
/** The same, if it is not SVGElement. */
const SVG = `
SVGAElement < SVGGraphicsElement: a
SVGAnimateElement < SVGAnimationElement: animate
SVGAnimateMotionElement < SVGAnimationElement: animateMotion
SVGAnimateTransformElement < SVGAnimationElement: animateTransform
SVGAnimationElement:
SVGCircleElement < SVGGeometryElement: circle
SVGClipPathElement: clipPath
SVGComponentTransferFunctionElement:
SVGDefsElement < SVGGraphicsElement: defs
SVGDescElement: desc
SVGEllipseElement < SVGGeometryElement: ellipse
SVGFEBlendElement: feBlend
SVGFEColorMatrixElement: feColorMatrix
SVGFEComponentTransferElement: feComponentTransfer
SVGFECompositeElement: feComposite
SVGFEConvolveMatrixElement: feConvolveMatrix
SVGFEDiffuseLightingElement: feDiffuseLighting
SVGFEDisplacementMapElement: feDisplacementMap
SVGFEDistantLightElement: feDistantLight
SVGFEDropShadowElement: feDropShadow
SVGFEFloodElement: feFlood
SVGFEFuncAElement < SVGComponentTransferFunctionElement: feFuncA
SVGFEFuncBElement < SVGComponentTransferFunctionElement: feFuncB
SVGFEFuncGElement < SVGComponentTransferFunctionElement: feFuncG
SVGFEFuncRElement < SVGComponentTransferFunctionElement: feFuncR
SVGFEGaussianBlurElement: feGaussianBlur
SVGFEImageElement: feImage
SVGFEMergeElement: feMerge
SVGFEMergeNodeElement: feMergeNode
SVGFEMorphologyElement: feMorphology
SVGFEOffsetElement: feOffset
SVGFEPointLightElement: fePointLight
SVGFESpecularLightingElement: feSpecularLighting
SVGFESpotLightElement: feSpotLight
SVGFETileElement: feTile
SVGFETurbulenceElement: feTurbulence
SVGFilterElement: filter
SVGForeignObjectElement < SVGGraphicsElement: foreignObject
SVGGElement < SVGGraphicsElement: g
SVGGeometryElement < SVGGraphicsElement:
SVGGradientElement:
SVGGraphicsElement:
SVGImageElement < SVGGraphicsElement: image
SVGLineElement < SVGGeometryElement: line
SVGLinearGradientElement < SVGGradientElement: linearGradient
SVGMPathElement: mpath
SVGMarkerElement: marker
SVGMaskElement: mask
SVGMetadataElement: metadata
SVGPathElement < SVGGeometryElement: path
SVGPatternElement: pattern
SVGPolygonElement < SVGGeometryElement: polygon
SVGPolylineElement < SVGGeometryElement: polyline
SVGRadialGradientElement < SVGGradientElement: radialGradient
SVGRectElement < SVGGeometryElement: rect
SVGSVGElement < SVGGraphicsElement: svg
SVGScriptElement: script
SVGSetElement < SVGAnimationElement: set
SVGStopElement: stop
SVGStyleElement: style
SVGSwitchElement < SVGGraphicsElement: switch
SVGSymbolElement < SVGGraphicsElement: symbol
SVGTSpanElement < SVGTextPositioningElement: tspan
SVGTextContentElement < SVGGraphicsElement:
SVGTextElement < SVGTextPositioningElement: text
SVGTextPathElement < SVGTextContentElement: textPath
SVGTextPositioningElement < SVGTextContentElement:
SVGTitleElement: title
SVGUseElement < SVGGraphicsElement: use
SVGViewElement: view`;

interface Classes { readonly byTag: ReadonlyMap<string, string>; readonly parents: ReadonlyMap<string, string> }
function read(text: string, base: string): Classes {
  const [byTag, parents] = [new Map<string, string>(), new Map<string, string>()];
  for (const line of text.trim().split("\n")) {
    const [name, tags] = line.split(":") as [string, string];
    const [own, parent = base] = name.split(" < ") as [string, string?];
    if (own !== base) parents.set(own, parent);
    for (const tag of tags.split(" ")) if (tag !== "") byTag.set(tag, own);
  }
  return { byTag, parents };
}
let tables: { html: Classes; svg: Classes } | null = null;
/** Read when somebody asks for the first time. */
export const tagClasses = (): { html: Classes; svg: Classes } => (tables ??= { html: read(HTML, "HTMLElement"), svg: read(SVG, "SVGElement") });

/** The class that a class of an element comes from, or null if it is not one of these. */
export const parentOfClass = (name: string): string | null => tagClasses().html.parents.get(name) ?? tagClasses().svg.parents.get(name) ?? null;
/** https://html.spec.whatwg.org/multipage/custom-elements.html#valid-custom-element-name, of the signs that everybody uses. */
const OWN_NAME = /^(?!(?:annotation-xml|color-profile|font-face(?:-(?:src|uri|format|name))?|missing-glyph)$)[a-z][a-z\d]*-[a-z\d-]*$/;
/** Null if it is not known. An element with a name of the project's own is an HTMLElement until a class for it is defined, and nobody can do that here. */
export function classOfTag(tag: string, isSvg: boolean): string | null {
  if (isSvg) return tagClasses().svg.byTag.get(tag) ?? null;
  const small = tag.toLowerCase();
  return tagClasses().html.byTag.get(small) ?? (OWN_NAME.test(small) ? "HTMLElement" : null);
}
