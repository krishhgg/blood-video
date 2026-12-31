// Written by test/fixtures/kinds/record-page.mjs, from Google Chrome for Testing 161.0.8219.4 on linux arm64. Do not change it by hand.
// Every name that the objects of a page have, by class, without `constructor`. A class also has the names of the one that it comes from. The
// renderer takes some names here for code that makes style sheets, so they have a dot in them.
export const KIND_NAMES: Readonly<Record<string, readonly [from: string | null, names: string]>> = {
  AbortController: [null, `
abort signal`],
  AbortSignal: ["EventTarget", `
aborted onabort reason throwIfAborted`],
  CanvasRenderingContext2D: [null, `
arc arcTo beginPath bezierCurveTo canvas clearRect clip closePath createConicGradient createImageData createLinearGradient createPattern
createRadialGradient direction drawElementImage drawFocusIfNeeded drawImage ellipse fill fillRect fillStyle fillText filter font fontKerning
fontStretch fontVariantCaps getContextAttributes getImageData getLineDash getTransform globalAlpha globalCompositeOperation imageSmoothingEnabled
imageSmoothingQuality isContextLost isPointInPath isPointInStroke lang letterSpacing lineCap lineDashOffset lineJoin lineTo lineWidth measureText
miterLimit moveTo putImageData quadraticCurveTo rect reset resetTransform restore rotate roundRect save scale setLineDash setTransform shadowBlur
shadowColor shadowOffsetX shadowOffsetY stroke strokeRect strokeStyle strokeText textAlign textBaseline textRendering transform translate wordSpacing`],
  Crypto: [null, `
getRandomValues randomUUID subtle`],
  DOMTokenList: [null, `
add contains entries forEach item keys length remove replace supports toString toggle value values`],
  Document: ["Node", `
URL activeElement activeViewTransition adoptNode adoptedStyle.Sheets alinkColor all anchors append applets ariaNotify bgColor body captureEvents
caretPositionFromPoint caretRangeFromPoint characterSet charset childElementCount children clear close compatMode contentType convertPointFromNode
convertQuadFromNode convertRectFromNode cookie createAttribute createAttributeNS createCDATASection createComment createDocumentFragment
create.Element create.ElementNS createEvent createExpression createNSResolver createNodeIterator createProcessingInstruction createRange
createTextNode createTreeWalker currentScript customElementRegistry defaultView designMode dir doctype documentElement documentURI domain
elementFromPoint elementsFromPoint embeds evaluate execCommand exitFullscreen exitPictureInPicture exitPointerLock featurePolicy fgColor
firstElementChild fonts forms fragmentDirective fullscreen fullscreenElement fullscreenEnabled getAnimations getBoxQuads getElementById
getElementsByClassName getElementsByName getElements.ByTagName getElements.ByTagNameNS getSelection hasFocus hasPrivateToken hasRedemptionRecord
hasStorageAccess hasUnpartitionedCookieAccess head hidden images implementation importNode inputEncoding lastElementChild lastModified linkColor links
moveBefore onabort onanimationcancel onanimationend onanimationiteration onanimationstart onauxclick onbeforecopy onbeforecut onbeforeinput
onbeforematch onbeforepaste onbeforetoggle onbeforexrselect onblur oncancel oncanplay oncanplaythrough onchange onclick onclose oncommand
oncontentvisibilityautostatechange oncontextlost oncontextmenu oncontextrestored oncopy oncuechange oncut ondblclick ondrag ondragend ondragenter
ondragleave ondragover ondragstart ondrop ondurationchange onemptied onended onerror onfocus onformdata onfreeze onfullscreenchange onfullscreenerror
ongotpointercapture oninput oninstallresult oninvalid onkeydown onkeypress onkeyup onload onloadeddata onloadedmetadata onloadstart
onlostpointercapture onmousedown onmouseenter onmouseleave onmousemove onmouseout onmouseover onmouseup onmousewheel onpaste onpause onplay onplaying
onpointercancel onpointerdown onpointerenter onpointerleave onpointerlockchange onpointerlockerror onpointermove onpointerout onpointerover
onpointerrawupdate onpointerup onprerenderingchange onprogress onratechange onreadystatechange onreset onresize onresume onscroll onscrollend
onscrollsnapchange onscrollsnapchanging onsearch onsecuritypolicyviolation onseeked onseeking onselect onselectionchange onselectstart onslotchange
onstalled onsubmit onsuspend ontimeupdate ontoggle ontransitioncancel ontransitionend ontransitionrun ontransitionstart onvisibilitychange
onvolumechange onwaiting onwebkitanimationend onwebkitanimationiteration onwebkitanimationstart onwebkitfullscreenchange onwebkitfullscreenerror
onwebkittransitionend onwheel open pictureInPictureElement pictureInPictureEnabled plugins pointerLockElement prepend prerendering queryCommandEnabled
queryCommandIndeterm queryCommandState queryCommandSupported queryCommandValue query.Selector query.SelectorAll readyState referrer releaseEvents
replaceChildren requestStorageAccess rootElement scripts scrollingElement startViewTransition style.Sheets timeline title visibilityState vlinkColor
wasDiscarded webkitCancelFullScreen webkitCurrentFullScreenElement webkitExitFullscreen webkitFullscreenElement webkitFullscreenEnabled webkitHidden
webkitIsFullScreen webkitVisibilityState write writeln xmlEncoding xmlStandalone xmlVersion`],
  Element: ["Node", `
activeViewTransition after afterHTML afterHTMLUnsafe animate append appendHTML appendHTMLUnsafe ariaActionsElements ariaActiveDescendantElement
ariaAtomic ariaAutoComplete ariaBrailleLabel ariaBrailleRoleDescription ariaBusy ariaChecked ariaColCount ariaColIndex ariaColIndexText ariaColSpan
ariaControlsElements ariaCurrent ariaDescribedByElements ariaDescription ariaDetailsElements ariaDisabled ariaErrorMessageElements ariaExpanded
ariaFlowToElements ariaHasPopup ariaHidden ariaInvalid ariaKeyShortcuts ariaLabel ariaLabelledByElements ariaLevel ariaLive ariaModal ariaMultiLine
ariaMultiSelectable ariaNotify ariaOrientation ariaPlaceholder ariaPosInSet ariaPressed ariaReadOnly ariaRelevant ariaRequired ariaRoleDescription
ariaRowCount ariaRowIndex ariaRowIndexText ariaRowSpan ariaSelected ariaSetSize ariaSort ariaValueMax ariaValueMin ariaValueNow ariaValueText
assignedSlot attachShadow attributes before beforeHTML beforeHTMLUnsafe checkVisibility childElementCount children classList className clientHeight
clientLeft clientTop clientWidth closest computedStyleMap convertPointFromNode convertQuadFromNode convertRectFromNode currentCSSZoom
customElementRegistry elementTiming firstElementChild getAnimations getAttribute getAttributeNS getAttributeNames getAttributeNode getAttributeNodeNS
getBoundingClientRect getBoxQuads getClientRects getElementsByClassName getElements.ByTagName getElements.ByTagNameNS getHTML hasAttribute
hasAttributeNS hasAttributes hasPointerCapture id inner.HTML insertAdjacentElement insertAdjacentHTML insertAdjacentText lastElementChild localName
matches moveBefore namespaceURI nextElementSibling onbeforecopy onbeforecut onbeforepaste onfullscreenchange onfullscreenerror onsearch
onwebkitfullscreenchange onwebkitfullscreenerror outerHTML part prefix prepend prependHTML prependHTMLUnsafe previousElementSibling pseudo
query.Selector query.SelectorAll releasePointerCapture remove removeAttribute removeAttributeNS removeAttributeNode replaceChildren replaceWith
replaceWithHTML replaceWithHTMLUnsafe requestFullscreen requestPointerLock role scroll scrollBy scrollHeight scrollIntoView scrollIntoViewIfNeeded
scrollLeft scrollTo scrollTop scrollWidth setAttribute setAttributeNS setAttributeNode setAttributeNodeNS setHTML setHTMLUnsafe setPointerCapture
shadowRoot slot startViewTransition streamAfterHTML streamAfterHTMLUnsafe streamAppendHTML streamAppendHTMLUnsafe streamBeforeHTML
streamBeforeHTMLUnsafe streamHTML streamHTMLUnsafe streamPrependHTML streamPrependHTMLUnsafe streamReplaceWithHTML streamReplaceWithHTMLUnsafe tagName
toggleAttribute webkitMatchesSelector webkitRequestFullScreen webkitRequestFullscreen`],
  Event: [null, `
AT_TARGET BUBBLING_PHASE CAPTURING_PHASE NONE bubbles cancelBubble cancelable composed composedPath currentTarget defaultPrevented eventPhase
initEvent isTrusted preventDefault returnValue srcElement stopImmediatePropagation stopPropagation target timeStamp type`],
  EventTarget: [null, `
addEventListener dispatchEvent removeEventListener when`],
  FontFace: [null, `
ascentOverride descentOverride display family featureSettings lineGapOverride load loaded sizeAdjust status stretch style unicodeRange variant
variationSettings weight width`],
  FontFaceSet: ["EventTarget", `
add check clear delete entries forEach has keys load onloading onloadingdone onloadingerror ready size status values`],
  HTMLBodyElement: ["HTMLElement", `
aLink background bgColor link onafterprint onbeforeprint onbeforeunload onblur onerror onfocus ongamepadconnected ongamepaddisconnected onhashchange
onlanguagechange onload onmessage onmessageerror onoffline ononline onpagehide onpageshow onpopstate onrejectionhandled onresize onscroll onstorage
onunhandledrejection onunload text vLink`],
  HTMLDocument: ["Document", `
location`],
  HTMLElement: ["Element", `
accessKey attachInternals attributeStyleMap autocapitalize autocorrect autofocus blur click contentEditable dataset dir draggable editContext
enterKeyHint focus focusGroup focusGroupStart hidden hidePopover inert innerText inputMode isContentEditable lang nonce offsetHeight offsetLeft
offsetParent offsetTop offsetWidth onabort onanimationcancel onanimationend onanimationiteration onanimationstart onauxclick onbeforeinput
onbeforematch onbeforetoggle onbeforexrselect onblur oncancel oncanplay oncanplaythrough onchange onclick onclose oncommand
oncontentvisibilityautostatechange oncontextlost oncontextmenu oncontextrestored oncopy oncuechange oncut ondblclick ondrag ondragend ondragenter
ondragleave ondragover ondragstart ondrop ondurationchange onemptied onended onerror onfocus onformdata ongotpointercapture oninput oninstallresult
oninvalid onkeydown onkeypress onkeyup onload onloadeddata onloadedmetadata onloadstart onlostpointercapture onmousedown onmouseenter onmouseleave
onmousemove onmouseout onmouseover onmouseup onmousewheel onpaste onpause onplay onplaying onpointercancel onpointerdown onpointerenter onpointerleave
onpointermove onpointerout onpointerover onpointerrawupdate onpointerup onprogress onratechange onreset onresize onscroll onscrollend
onscrollsnapchange onscrollsnapchanging onsecuritypolicyviolation onseeked onseeking onselect onselectionchange onselectstart onslotchange onstalled
onsubmit onsuspend ontimeupdate ontoggle ontransitioncancel ontransitionend ontransitionrun ontransitionstart onvolumechange onwaiting
onwebkitanimationend onwebkitanimationiteration onwebkitanimationstart onwebkittransitionend onwheel outerText popover showPopover spellcheck style
tabIndex title togglePopover translate virtualKeyboardPolicy writingSuggestions`],
  HTMLHtmlElement: ["HTMLElement", `
version`],
  ImageBitmap: [null, `
close height width`],
  IntersectionObserver: [null, `
delay disconnect observe root rootMargin scrollMargin takeRecords thresholds trackVisibility unobserve`],
  Intl: [null, `
Collator DateTimeFormat DisplayNames DurationFormat ListFormat Locale NumberFormat PluralRules RelativeTimeFormat Segmenter getCanonicalLocales
supportedValuesOf v8BreakIterator`],
  MediaQueryList: ["EventTarget", `
addListener matches media onchange removeListener`],
  MessageChannel: [null, `
port1 port2`],
  MessagePort: ["EventTarget", `
close onmessage onmessageerror postMessage start`],
  MutationObserver: [null, `
disconnect observe takeRecords`],
  Node: ["EventTarget", `
ATTRIBUTE_NODE CDATA_SECTION_NODE COMMENT_NODE DOCUMENT_FRAGMENT_NODE DOCUMENT_NODE DOCUMENT_POSITION_CONTAINED_BY DOCUMENT_POSITION_CONTAINS
DOCUMENT_POSITION_DISCONNECTED DOCUMENT_POSITION_FOLLOWING DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC DOCUMENT_POSITION_PRECEDING DOCUMENT_TYPE_NODE
ELEMENT_NODE ENTITY_NODE ENTITY_REFERENCE_NODE NOTATION_NODE PROCESSING_INSTRUCTION_NODE TEXT_NODE appendChild baseURI childNodes cloneNode
compareDocumentPosition contains firstChild getRootNode hasChildNodes insertBefore isConnected isDefaultNamespace isEqualNode isSameNode lastChild
lookupNamespaceURI lookupPrefix nextSibling nodeName nodeType nodeValue normalize ownerDocument parentElement parentNode previousSibling removeChild
replaceChild textContent`],
  NodeList: [null, `
entries forEach item keys length values`],
  OffscreenCanvas: ["EventTarget", `
clearElementGeometry convertToBlob getContext getElementImageDefaultSize height oncontextlost oncontextrestored transferToImageBitmap
updateElementGeometry width`],
  OffscreenCanvasRenderingContext2D: [null, `
arc arcTo beginPath bezierCurveTo canvas clearRect clip closePath createConicGradient createImageData createLinearGradient createPattern
createRadialGradient direction drawElementImage drawImage ellipse fill fillRect fillStyle fillText filter font fontKerning fontStretch fontVariantCaps
getContextAttributes getImageData getLineDash getTransform globalAlpha globalCompositeOperation imageSmoothingEnabled imageSmoothingQuality
isContextLost isPointInPath isPointInStroke lang letterSpacing lineCap lineDashOffset lineJoin lineTo lineWidth measureText miterLimit moveTo
putImageData quadraticCurveTo rect reset resetTransform restore rotate roundRect save scale setLineDash setTransform shadowBlur shadowColor
shadowOffsetX shadowOffsetY stroke strokeRect strokeStyle strokeText textAlign textBaseline textRendering transform translate wordSpacing`],
  Path2D: [null, `
addPath arc arcTo bezierCurveTo closePath ellipse lineTo moveTo quadraticCurveTo rect roundRect`],
  Performance: ["EventTarget", `
clearMarks clearMeasures clearResourceTimings eventCounts getEntries getEntriesByName getEntriesByType interactionCount mark measure memory navigation
now onresourcetimingbufferfull setResourceTimingBufferSize timeOrigin timing toJSON`],
  ResizeObserver: [null, `
disconnect observe unobserve`],
  TextTrackCue: ["EventTarget", `
endTime id onenter onexit pauseOnExit startTime track`],
  VTTCue: ["TextTrackCue", `
align getCueAsHTML line position size snapToLines text vertical`],
};
