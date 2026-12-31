// Written by test/fixtures/kinds/record-page.mjs, from Google Chrome for Testing 161.0.8219.4 on linux arm64. Do not change it by hand.
// Every name that the objects of a page have, by class, without `constructor`. A class also has the names of the one that it comes from. Behind
// a method there is `()`, behind what can be written `=`, and behind a constant `#`. The
// renderer takes some names here for code that makes style sheets, so they have a dot in them.
export const KIND_NAMES: Readonly<Record<string, readonly [from: string | null, names: string]>> = {
  AbortController: [null, `
abort() signal`],
  AbortSignal: ["EventTarget", `
aborted onabort= reason throwIfAborted()`],
  CanvasRenderingContext2D: [null, `
arc() arcTo() beginPath() bezierCurveTo() canvas clearRect() clip() closePath() createConicGradient() createImageData() createLinearGradient()
createPattern() createRadialGradient() direction= drawElementImage() drawFocusIfNeeded() drawImage() ellipse() fill() fillRect() fillStyle= fillText()
filter= font= fontKerning= fontStretch= fontVariantCaps= getContextAttributes() getImageData() getLineDash() getTransform() globalAlpha=
globalCompositeOperation= imageSmoothingEnabled= imageSmoothingQuality= isContextLost() isPointInPath() isPointInStroke() lang= letterSpacing=
lineCap= lineDashOffset= lineJoin= lineTo() lineWidth= measureText() miterLimit= moveTo() putImageData() quadraticCurveTo() rect() reset()
resetTransform() restore() rotate() roundRect() save() scale() setLineDash() setTransform() shadowBlur= shadowColor= shadowOffsetX= shadowOffsetY=
stroke() strokeRect() strokeStyle= strokeText() textAlign= textBaseline= textRendering= transform() translate() wordSpacing=`],
  Crypto: [null, `
getRandomValues() randomUUID() subtle`],
  DOMTokenList: [null, `
add() contains() entries() forEach() item() keys() length remove() replace() supports() toString() toggle() value= values()`],
  Document: ["Node", `
URL activeElement activeViewTransition adoptNode() adoptedStyle.Sheets= alinkColor= all anchors append() applets ariaNotify() bgColor= body=
captureEvents() caretPositionFromPoint() caretRangeFromPoint() characterSet charset childElementCount children clear() close() compatMode contentType
convertPointFromNode() convertQuadFromNode() convertRectFromNode() cookie= createAttribute() createAttributeNS() createCDATASection() createComment()
createDocumentFragment() create.Element() create.ElementNS() createEvent() createExpression() createNSResolver() createNodeIterator()
createProcessingInstruction() createRange() createTextNode() createTreeWalker() currentScript customElementRegistry defaultView designMode= dir=
doctype documentElement documentURI domain= elementFromPoint() elementsFromPoint() embeds evaluate() execCommand() exitFullscreen()
exitPictureInPicture() exitPointerLock() featurePolicy fgColor= firstElementChild fonts forms fragmentDirective fullscreen= fullscreenElement=
fullscreenEnabled= getAnimations() getBoxQuads() getElementById() getElementsByClassName() getElementsByName() getElements.ByTagName()
getElements.ByTagNameNS() getSelection() hasFocus() hasPrivateToken() hasRedemptionRecord() hasStorageAccess() hasUnpartitionedCookieAccess() head
hidden images implementation importNode() inputEncoding lastElementChild lastModified linkColor= links moveBefore() onabort= onanimationcancel=
onanimationend= onanimationiteration= onanimationstart= onauxclick= onbeforecopy= onbeforecut= onbeforeinput= onbeforematch= onbeforepaste=
onbeforetoggle= onbeforexrselect= onblur= oncancel= oncanplay= oncanplaythrough= onchange= onclick= onclose= oncommand=
oncontentvisibilityautostatechange= oncontextlost= oncontextmenu= oncontextrestored= oncopy= oncuechange= oncut= ondblclick= ondrag= ondragend=
ondragenter= ondragleave= ondragover= ondragstart= ondrop= ondurationchange= onemptied= onended= onerror= onfocus= onformdata= onfreeze=
onfullscreenchange= onfullscreenerror= ongotpointercapture= oninput= oninstallresult= oninvalid= onkeydown= onkeypress= onkeyup= onload= onloadeddata=
onloadedmetadata= onloadstart= onlostpointercapture= onmousedown= onmouseenter= onmouseleave= onmousemove= onmouseout= onmouseover= onmouseup=
onmousewheel= onpaste= onpause= onplay= onplaying= onpointercancel= onpointerdown= onpointerenter= onpointerleave= onpointerlockchange=
onpointerlockerror= onpointermove= onpointerout= onpointerover= onpointerrawupdate= onpointerup= onprerenderingchange= onprogress= onratechange=
onreadystatechange= onreset= onresize= onresume= onscroll= onscrollend= onscrollsnapchange= onscrollsnapchanging= onsearch= onsecuritypolicyviolation=
onseeked= onseeking= onselect= onselectionchange= onselectstart= onslotchange= onstalled= onsubmit= onsuspend= ontimeupdate= ontoggle=
ontransitioncancel= ontransitionend= ontransitionrun= ontransitionstart= onvisibilitychange= onvolumechange= onwaiting= onwebkitanimationend=
onwebkitanimationiteration= onwebkitanimationstart= onwebkitfullscreenchange= onwebkitfullscreenerror= onwebkittransitionend= onwheel= open()
pictureInPictureElement pictureInPictureEnabled plugins pointerLockElement prepend() prerendering queryCommandEnabled() queryCommandIndeterm()
queryCommandState() queryCommandSupported() queryCommandValue() query.Selector() query.SelectorAll() readyState referrer releaseEvents()
replaceChildren() requestStorageAccess() rootElement scripts scrollingElement startViewTransition() style.Sheets timeline title= visibilityState
vlinkColor= wasDiscarded webkitCancelFullScreen() webkitCurrentFullScreenElement webkitExitFullscreen() webkitFullscreenElement
webkitFullscreenEnabled webkitHidden webkitIsFullScreen webkitVisibilityState write() writeln() xmlEncoding xmlStandalone= xmlVersion=`],
  Element: ["Node", `
activeViewTransition after() afterHTML() afterHTMLUnsafe() animate() append() appendHTML() appendHTMLUnsafe() ariaActionsElements=
ariaActiveDescendantElement= ariaAtomic= ariaAutoComplete= ariaBrailleLabel= ariaBrailleRoleDescription= ariaBusy= ariaChecked= ariaColCount=
ariaColIndex= ariaColIndexText= ariaColSpan= ariaControlsElements= ariaCurrent= ariaDescribedByElements= ariaDescription= ariaDetailsElements=
ariaDisabled= ariaErrorMessageElements= ariaExpanded= ariaFlowToElements= ariaHasPopup= ariaHidden= ariaInvalid= ariaKeyShortcuts= ariaLabel=
ariaLabelledByElements= ariaLevel= ariaLive= ariaModal= ariaMultiLine= ariaMultiSelectable= ariaNotify() ariaOrientation= ariaPlaceholder=
ariaPosInSet= ariaPressed= ariaReadOnly= ariaRelevant= ariaRequired= ariaRoleDescription= ariaRowCount= ariaRowIndex= ariaRowIndexText= ariaRowSpan=
ariaSelected= ariaSetSize= ariaSort= ariaValueMax= ariaValueMin= ariaValueNow= ariaValueText= assignedSlot attachShadow() attributes before()
beforeHTML() beforeHTMLUnsafe() checkVisibility() childElementCount children classList= className= clientHeight clientLeft clientTop clientWidth
closest() computedStyleMap() convertPointFromNode() convertQuadFromNode() convertRectFromNode() currentCSSZoom customElementRegistry elementTiming=
firstElementChild getAnimations() getAttribute() getAttributeNS() getAttributeNames() getAttributeNode() getAttributeNodeNS() getBoundingClientRect()
getBoxQuads() getClientRects() getElementsByClassName() getElements.ByTagName() getElements.ByTagNameNS() getHTML() hasAttribute() hasAttributeNS()
hasAttributes() hasPointerCapture() id= inner.HTML= insertAdjacentElement() insertAdjacentHTML() insertAdjacentText() lastElementChild localName
matches() moveBefore() namespaceURI nextElementSibling onbeforecopy= onbeforecut= onbeforepaste= onfullscreenchange= onfullscreenerror= onsearch=
onwebkitfullscreenchange= onwebkitfullscreenerror= outerHTML= part= prefix prepend() prependHTML() prependHTMLUnsafe() previousElementSibling pseudo()
query.Selector() query.SelectorAll() releasePointerCapture() remove() removeAttribute() removeAttributeNS() removeAttributeNode() replaceChildren()
replaceWith() replaceWithHTML() replaceWithHTMLUnsafe() requestFullscreen() requestPointerLock() role= scroll() scrollBy() scrollHeight
scrollIntoView() scrollIntoViewIfNeeded() scrollLeft= scrollTo() scrollTop= scrollWidth setAttribute() setAttributeNS() setAttributeNode()
setAttributeNodeNS() setHTML() setHTMLUnsafe() setPointerCapture() shadowRoot slot= startViewTransition() streamAfterHTML() streamAfterHTMLUnsafe()
streamAppendHTML() streamAppendHTMLUnsafe() streamBeforeHTML() streamBeforeHTMLUnsafe() streamHTML() streamHTMLUnsafe() streamPrependHTML()
streamPrependHTMLUnsafe() streamReplaceWithHTML() streamReplaceWithHTMLUnsafe() tagName toggleAttribute() webkitMatchesSelector()
webkitRequestFullScreen() webkitRequestFullscreen()`],
  Event: [null, `
AT_TARGET# BUBBLING_PHASE# CAPTURING_PHASE# NONE# bubbles cancelBubble= cancelable composed composedPath() currentTarget defaultPrevented eventPhase
initEvent() isTrusted preventDefault() returnValue= srcElement stopImmediatePropagation() stopPropagation() target timeStamp type`],
  EventTarget: [null, `
addEventListener() dispatchEvent() removeEventListener() when()`],
  FontFace: [null, `
ascentOverride= descentOverride= display= family= featureSettings= lineGapOverride= load() loaded sizeAdjust= status stretch= style= unicodeRange=
variant= variationSettings= weight= width=`],
  FontFaceSet: ["EventTarget", `
add() check() clear() delete() entries() forEach() has() keys() load() onloading= onloadingdone= onloadingerror= ready size status values()`],
  HTMLAnchorElement: ["HTMLElement", `
charset= coords= download= hash= host= hostname= href= hreflang= interestForElement= name= origin password= pathname= ping= port= protocol=
referrerPolicy= rel= relList= rev= search= shape= target= text= toString() type= username=`],
  HTMLAreaElement: ["HTMLElement", `
alt= coords= download= hash= host= hostname= href= interestForElement= noHref= origin password= pathname= ping= port= protocol= referrerPolicy= rel=
relList= search= shape= target= toString() username=`],
  HTMLAudioElement: ["HTMLMediaElement", `
`],
  HTMLBRElement: ["HTMLElement", `
clear=`],
  HTMLBaseElement: ["HTMLElement", `
href= target=`],
  HTMLBodyElement: ["HTMLElement", `
aLink= background= bgColor= link= onafterprint= onbeforeprint= onbeforeunload= onblur= onerror= onfocus= ongamepadconnected= ongamepaddisconnected=
onhashchange= onlanguagechange= onload= onmessage= onmessageerror= onoffline= ononline= onpagehide= onpageshow= onpopstate= onrejectionhandled=
onresize= onscroll= onstorage= onunhandledrejection= onunload= text= vLink=`],
  HTMLButtonElement: ["HTMLElement", `
checkValidity() command= commandForElement= disabled= form formAction= formEnctype= formMethod= formNoValidate= formTarget= interestForElement= labels
name= popoverTargetAction= popoverTargetElement= reportValidity() setCustomValidity() type= validationMessage validity value= willValidate`],
  HTMLCanvasElement: ["HTMLElement", `
captureElementImage() captureStream() clearElementGeometry() content= getContext() getElementImageDefaultSize() getElementTransform() height=
onelementgeometryupdate= onpaint= requestPaint() toBlob() toDataURL() transferControlToOffscreen() updateElementGeometry() width=`],
  HTMLDListElement: ["HTMLElement", `
compact=`],
  HTMLDataElement: ["HTMLElement", `
value=`],
  HTMLDataListElement: ["HTMLElement", `
options`],
  HTMLDetailsElement: ["HTMLElement", `
name= open=`],
  HTMLDialogElement: ["HTMLElement", `
close() closedBy= open= requestClose() returnValue= show() showModal()`],
  HTMLDirectoryElement: ["HTMLElement", `
compact=`],
  HTMLDivElement: ["HTMLElement", `
align=`],
  HTMLDocument: ["Document", `
location=`],
  HTMLElement: ["Element", `
accessKey= attachInternals() attributeStyleMap autocapitalize= autocorrect= autofocus= blur() click() contentEditable= dataset dir= draggable=
editContext= enterKeyHint= focus() focusGroup= focusGroupStart= hidden= hidePopover() inert= innerText= inputMode= isContentEditable lang= nonce=
offsetHeight offsetLeft offsetParent offsetTop offsetWidth onabort= onanimationcancel= onanimationend= onanimationiteration= onanimationstart=
onauxclick= onbeforeinput= onbeforematch= onbeforetoggle= onbeforexrselect= onblur= oncancel= oncanplay= oncanplaythrough= onchange= onclick= onclose=
oncommand= oncontentvisibilityautostatechange= oncontextlost= oncontextmenu= oncontextrestored= oncopy= oncuechange= oncut= ondblclick= ondrag=
ondragend= ondragenter= ondragleave= ondragover= ondragstart= ondrop= ondurationchange= onemptied= onended= onerror= onfocus= onformdata=
ongotpointercapture= oninput= oninstallresult= oninvalid= onkeydown= onkeypress= onkeyup= onload= onloadeddata= onloadedmetadata= onloadstart=
onlostpointercapture= onmousedown= onmouseenter= onmouseleave= onmousemove= onmouseout= onmouseover= onmouseup= onmousewheel= onpaste= onpause=
onplay= onplaying= onpointercancel= onpointerdown= onpointerenter= onpointerleave= onpointermove= onpointerout= onpointerover= onpointerrawupdate=
onpointerup= onprogress= onratechange= onreset= onresize= onscroll= onscrollend= onscrollsnapchange= onscrollsnapchanging= onsecuritypolicyviolation=
onseeked= onseeking= onselect= onselectionchange= onselectstart= onslotchange= onstalled= onsubmit= onsuspend= ontimeupdate= ontoggle=
ontransitioncancel= ontransitionend= ontransitionrun= ontransitionstart= onvolumechange= onwaiting= onwebkitanimationend= onwebkitanimationiteration=
onwebkitanimationstart= onwebkittransitionend= onwheel= outerText= popover= showPopover() spellcheck= style= tabIndex= title= togglePopover()
translate= virtualKeyboardPolicy= writingSuggestions=`],
  HTMLEmbedElement: ["HTMLElement", `
align= getSVGDocument() height= name= src= type= width=`],
  HTMLFieldSetElement: ["HTMLElement", `
checkValidity() disabled= elements form name= reportValidity() setCustomValidity() type validationMessage validity willValidate`],
  HTMLFontElement: ["HTMLElement", `
color= face= size=`],
  HTMLFormElement: ["HTMLElement", `
acceptCharset= action= autocomplete= checkValidity() elements encoding= enctype= length method= name= noValidate= rel= relList= reportValidity()
requestSubmit() reset() submit() target=`],
  HTMLFrameElement: ["HTMLElement", `
contentDocument contentWindow frameBorder= longDesc= marginHeight= marginWidth= name= noResize= scrolling= src=`],
  HTMLFrameSetElement: ["HTMLElement", `
cols= onafterprint= onbeforeprint= onbeforeunload= onblur= onerror= onfocus= ongamepadconnected= ongamepaddisconnected= onhashchange=
onlanguagechange= onload= onmessage= onmessageerror= onoffline= ononline= onpagehide= onpageshow= onpopstate= onrejectionhandled= onresize= onscroll=
onstorage= onunhandledrejection= onunload= rows=`],
  HTMLHRElement: ["HTMLElement", `
align= color= noShade= size= width=`],
  HTMLHeadElement: ["HTMLElement", `
`],
  HTMLHeadingElement: ["HTMLElement", `
align=`],
  HTMLHtmlElement: ["HTMLElement", `
version=`],
  HTMLIFrameElement: ["HTMLElement", `
align= allow= allowFullscreen= allowPaymentRequest= contentDocument contentWindow credentialless= csp= featurePolicy frameBorder= getSVGDocument()
height= loading= longDesc= marginHeight= marginWidth= name= privateToken= referrerPolicy= sandbox= scrolling= src= srcdoc= width=`],
  HTMLImageElement: ["HTMLElement", `
align= alt= border= complete crossOrigin= currentSrc decode() decoding= fetchPriority= height= hspace= isMap= loading= longDesc= lowsrc= name=
naturalHeight naturalWidth referrerPolicy= sizes= src= srcset= useMap= vspace= width= x y`],
  HTMLInputElement: ["HTMLElement", `
accept= align= alt= autocomplete= checkValidity() checked= createValueRange() defaultChecked= defaultValue= dirName= disabled= files= form formAction=
formEnctype= formMethod= formNoValidate= formTarget= height= incremental= indeterminate= labels list max= maxLength= min= minLength= multiple= name=
pattern= placeholder= popoverTargetAction= popoverTargetElement= readOnly= reportValidity() required= select() selectionDirection= selectionEnd=
selectionStart= setCustomValidity() setRangeText() setSelectionRange() showPicker() size= src= step= stepDown() stepUp() type= useMap=
validationMessage validity value= valueAsDate= valueAsNumber= webkitEntries webkitdirectory= width= willValidate`],
  HTMLLIElement: ["HTMLElement", `
type= value=`],
  HTMLLabelElement: ["HTMLElement", `
control form htmlFor=`],
  HTMLLegendElement: ["HTMLElement", `
align= form`],
  HTMLLinkElement: ["HTMLElement", `
as= blocking= charset= crossOrigin= disabled= fetchPriority= href= hreflang= imageSizes= imageSrcset= integrity= media= referrerPolicy= rel= relList=
rev= sheet sizes= target= type=`],
  HTMLMapElement: ["HTMLElement", `
areas name=`],
  HTMLMarqueeElement: ["HTMLElement", `
behavior= bgColor= direction= height= hspace= loop= scrollAmount= scrollDelay= start() stop() trueSpeed= vspace= width=`],
  HTMLMediaElement: ["HTMLElement", `
HAVE_CURRENT_DATA# HAVE_ENOUGH_DATA# HAVE_FUTURE_DATA# HAVE_METADATA# HAVE_NOTHING# NETWORK_EMPTY# NETWORK_IDLE# NETWORK_LOADING# NETWORK_NO_SOURCE#
addTextTrack() autoplay= buffered canPlayType() captureStream() controls= controlsList= crossOrigin= currentSrc currentTime= defaultMuted=
defaultPlaybackRate= disableRemotePlayback= duration ended error load() loading= loop= mediaKeys muted= networkState onencrypted= onwaitingforkey=
pause() paused play() playbackRate= played preload= preservesPitch= readyState remote seekable seeking setMediaKeys() setSinkId() sinkId src=
srcObject= textTracks volume= webkitAudioDecodedByteCount webkitVideoDecodedByteCount`],
  HTMLMenuElement: ["HTMLElement", `
compact=`],
  HTMLMetaElement: ["HTMLElement", `
content= httpEquiv= media= name= scheme=`],
  HTMLMeterElement: ["HTMLElement", `
high= labels low= max= min= optimum= value=`],
  HTMLModElement: ["HTMLElement", `
cite= dateTime=`],
  HTMLOListElement: ["HTMLElement", `
compact= reversed= start= type=`],
  HTMLObjectElement: ["HTMLElement", `
align= archive= border= checkValidity() code= codeBase= codeType= contentDocument contentWindow data= declare= form getSVGDocument() height= hspace=
name= reportValidity() setCustomValidity() standby= type= useMap= validationMessage validity vspace= width= willValidate`],
  HTMLOptGroupElement: ["HTMLElement", `
disabled= label=`],
  HTMLOptionElement: ["HTMLElement", `
defaultSelected= disabled= form index label= selected= text= value=`],
  HTMLOutputElement: ["HTMLElement", `
checkValidity() defaultValue= form htmlFor= labels name= reportValidity() setCustomValidity() type validationMessage validity value= willValidate`],
  HTMLParagraphElement: ["HTMLElement", `
align=`],
  HTMLParamElement: ["HTMLElement", `
name= type= value= valueType=`],
  HTMLPictureElement: ["HTMLElement", `
`],
  HTMLPreElement: ["HTMLElement", `
width=`],
  HTMLProgressElement: ["HTMLElement", `
labels max= position value=`],
  HTMLQuoteElement: ["HTMLElement", `
cite=`],
  HTMLScriptElement: ["HTMLElement", `
async= blocking= charset= crossOrigin= defer= event= fetchPriority= htmlFor= innerText= integrity= noModule= referrerPolicy= src= text= textContent=
type=`],
  HTMLSelectElement: ["HTMLElement", `
add() autocomplete= checkValidity() disabled= form item() labels length= multiple= name= namedItem() options remove() reportValidity() required=
selectedIndex= selectedOptions setCustomValidity() showPicker() size= type validationMessage validity value= willValidate`],
  HTMLSlotElement: ["HTMLElement", `
assign() assignedElements() assignedNodes() name=`],
  HTMLSourceElement: ["HTMLElement", `
height= media= sizes= src= srcset= type= width=`],
  HTMLSpanElement: ["HTMLElement", `
`],
  HTMLStyleElement: ["HTMLElement", `
blocking= disabled= media= sheet type=`],
  HTMLTableCaptionElement: ["HTMLElement", `
align=`],
  HTMLTableCellElement: ["HTMLElement", `
abbr= align= axis= bgColor= cellIndex ch= chOff= colSpan= headers= height= noWrap= rowSpan= scope= vAlign= width=`],
  HTMLTableColElement: ["HTMLElement", `
align= ch= chOff= span= vAlign= width=`],
  HTMLTableElement: ["HTMLElement", `
align= bgColor= border= caption= cellPadding= cellSpacing= createCaption() createTBody() createTFoot() createTHead() deleteCaption() deleteRow()
deleteTFoot() deleteTHead() frame= insertRow() rows rules= summary= tBodies tFoot= tHead= width=`],
  HTMLTableRowElement: ["HTMLElement", `
align= bgColor= cells ch= chOff= deleteCell() insertCell() rowIndex sectionRowIndex vAlign=`],
  HTMLTableSectionElement: ["HTMLElement", `
align= ch= chOff= deleteRow() insertRow() rows vAlign=`],
  HTMLTemplateElement: ["HTMLElement", `
content htmlFor= shadowRootClonable= shadowRootCustomElementRegistry= shadowRootDelegatesFocus= shadowRootMode= shadowRootReferenceTarget=
shadowRootSerializable= shadowRootSlotAssignment=`],
  HTMLTextAreaElement: ["HTMLElement", `
autocomplete= checkValidity() cols= createValueRange() defaultValue= dirName= disabled= form labels maxLength= minLength= name= placeholder= readOnly=
reportValidity() required= rows= select() selectionDirection= selectionEnd= selectionStart= setCustomValidity() setRangeText() setSelectionRange()
textLength type validationMessage validity value= willValidate wrap=`],
  HTMLTimeElement: ["HTMLElement", `
dateTime=`],
  HTMLTitleElement: ["HTMLElement", `
text=`],
  HTMLTrackElement: ["HTMLElement", `
ERROR# LOADED# LOADING# NONE# default= kind= label= readyState src= srclang= track`],
  HTMLUListElement: ["HTMLElement", `
compact= type=`],
  HTMLUnknownElement: ["HTMLElement", `
`],
  HTMLVideoElement: ["HTMLMediaElement", `
cancelVideoFrameCallback() disablePictureInPicture= getVideoPlaybackQuality() height= onenterpictureinpicture= onleavepictureinpicture= playsInline=
poster= requestPictureInPicture() requestVideoFrameCallback() videoHeight videoWidth webkitDecodedFrameCount webkitDroppedFrameCount width=`],
  ImageBitmap: [null, `
close() height width`],
  IntersectionObserver: [null, `
delay disconnect() observe() root rootMargin scrollMargin takeRecords() thresholds trackVisibility unobserve()`],
  Intl: [null, `
Collator() DateTimeFormat() DisplayNames() DurationFormat() ListFormat() Locale() NumberFormat() PluralRules() RelativeTimeFormat() Segmenter()
getCanonicalLocales() supportedValuesOf() v8BreakIterator()`],
  MediaQueryList: ["EventTarget", `
addListener() matches media onchange= removeListener()`],
  MessageChannel: [null, `
port1 port2`],
  MessagePort: ["EventTarget", `
close() onmessage= onmessageerror= postMessage() start()`],
  MutationObserver: [null, `
disconnect() observe() takeRecords()`],
  Node: ["EventTarget", `
ATTRIBUTE_NODE# CDATA_SECTION_NODE# COMMENT_NODE# DOCUMENT_FRAGMENT_NODE# DOCUMENT_NODE# DOCUMENT_POSITION_CONTAINED_BY# DOCUMENT_POSITION_CONTAINS#
DOCUMENT_POSITION_DISCONNECTED# DOCUMENT_POSITION_FOLLOWING# DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC# DOCUMENT_POSITION_PRECEDING#
DOCUMENT_TYPE_NODE# ELEMENT_NODE# ENTITY_NODE# ENTITY_REFERENCE_NODE# NOTATION_NODE# PROCESSING_INSTRUCTION_NODE# TEXT_NODE# appendChild() baseURI
childNodes cloneNode() compareDocumentPosition() contains() firstChild getRootNode() hasChildNodes() insertBefore() isConnected isDefaultNamespace()
isEqualNode() isSameNode() lastChild lookupNamespaceURI() lookupPrefix() nextSibling nodeName nodeType nodeValue= normalize() ownerDocument
parentElement parentNode previousSibling removeChild() replaceChild() textContent=`],
  NodeList: [null, `
entries() forEach() item() keys() length values()`],
  OffscreenCanvas: ["EventTarget", `
clearElementGeometry() convertToBlob() getContext() getElementImageDefaultSize() height= oncontextlost= oncontextrestored= transferToImageBitmap()
updateElementGeometry() width=`],
  OffscreenCanvasRenderingContext2D: [null, `
arc() arcTo() beginPath() bezierCurveTo() canvas clearRect() clip() closePath() createConicGradient() createImageData() createLinearGradient()
createPattern() createRadialGradient() direction= drawElementImage() drawImage() ellipse() fill() fillRect() fillStyle= fillText() filter= font=
fontKerning= fontStretch= fontVariantCaps= getContextAttributes() getImageData() getLineDash() getTransform() globalAlpha= globalCompositeOperation=
imageSmoothingEnabled= imageSmoothingQuality= isContextLost() isPointInPath() isPointInStroke() lang= letterSpacing= lineCap= lineDashOffset=
lineJoin= lineTo() lineWidth= measureText() miterLimit= moveTo() putImageData() quadraticCurveTo() rect() reset() resetTransform() restore() rotate()
roundRect() save() scale() setLineDash() setTransform() shadowBlur= shadowColor= shadowOffsetX= shadowOffsetY= stroke() strokeRect() strokeStyle=
strokeText() textAlign= textBaseline= textRendering= transform() translate() wordSpacing=`],
  Path2D: [null, `
addPath() arc() arcTo() bezierCurveTo() closePath() ellipse() lineTo() moveTo() quadraticCurveTo() rect() roundRect()`],
  Performance: ["EventTarget", `
clearMarks() clearMeasures() clearResourceTimings() eventCounts getEntries() getEntriesByName() getEntriesByType() interactionCount mark() measure()
memory navigation now() onresourcetimingbufferfull= setResourceTimingBufferSize() timeOrigin timing toJSON()`],
  ResizeObserver: [null, `
disconnect() observe() unobserve()`],
  SVGAElement: ["SVGGraphicsElement", `
download= href hreflang= interestForElement= ping= referrerPolicy= rel= relList= target type=`],
  SVGAnimateElement: ["SVGAnimationElement", `
`],
  SVGAnimateMotionElement: ["SVGAnimationElement", `
`],
  SVGAnimateTransformElement: ["SVGAnimationElement", `
`],
  SVGAnimationElement: ["SVGElement", `
beginElement() beginElementAt() endElement() endElementAt() getCurrentTime() getSimpleDuration() getStartTime() onbegin= onend= onrepeat=
requiredExtensions systemLanguage targetElement`],
  SVGCircleElement: ["SVGGeometryElement", `
cx cy r`],
  SVGClipPathElement: ["SVGElement", `
clipPathUnits transform`],
  SVGComponentTransferFunctionElement: ["SVGElement", `
SVG_FECOMPONENTTRANSFER_TYPE_DISCRETE# SVG_FECOMPONENTTRANSFER_TYPE_GAMMA# SVG_FECOMPONENTTRANSFER_TYPE_IDENTITY# SVG_FECOMPONENTTRANSFER_TYPE_LINEAR#
SVG_FECOMPONENTTRANSFER_TYPE_TABLE# SVG_FECOMPONENTTRANSFER_TYPE_UNKNOWN# amplitude exponent intercept offset slope tableValues type`],
  SVGDefsElement: ["SVGGraphicsElement", `
`],
  SVGDescElement: ["SVGElement", `
`],
  SVGElement: ["Element", `
attributeStyleMap autofocus= blur() className dataset focus() focusGroup= focusGroupStart= nonce= onabort= onanimationcancel= onanimationend=
onanimationiteration= onanimationstart= onauxclick= onbeforeinput= onbeforematch= onbeforetoggle= onbeforexrselect= onblur= oncancel= oncanplay=
oncanplaythrough= onchange= onclick= onclose= oncommand= oncontentvisibilityautostatechange= oncontextlost= oncontextmenu= oncontextrestored= oncopy=
oncuechange= oncut= ondblclick= ondrag= ondragend= ondragenter= ondragleave= ondragover= ondragstart= ondrop= ondurationchange= onemptied= onended=
onerror= onfocus= onformdata= ongotpointercapture= oninput= oninstallresult= oninvalid= onkeydown= onkeypress= onkeyup= onload= onloadeddata=
onloadedmetadata= onloadstart= onlostpointercapture= onmousedown= onmouseenter= onmouseleave= onmousemove= onmouseout= onmouseover= onmouseup=
onmousewheel= onpaste= onpause= onplay= onplaying= onpointercancel= onpointerdown= onpointerenter= onpointerleave= onpointermove= onpointerout=
onpointerover= onpointerrawupdate= onpointerup= onprogress= onratechange= onreset= onresize= onscroll= onscrollend= onscrollsnapchange=
onscrollsnapchanging= onsecuritypolicyviolation= onseeked= onseeking= onselect= onselectionchange= onselectstart= onslotchange= onstalled= onsubmit=
onsuspend= ontimeupdate= ontoggle= ontransitioncancel= ontransitionend= ontransitionrun= ontransitionstart= onvolumechange= onwaiting=
onwebkitanimationend= onwebkitanimationiteration= onwebkitanimationstart= onwebkittransitionend= onwheel= ownerSVGElement style= tabIndex=
viewportElement`],
  SVGEllipseElement: ["SVGGeometryElement", `
cx cy rx ry`],
  SVGFEBlendElement: ["SVGElement", `
SVG_FEBLEND_MODE_COLOR# SVG_FEBLEND_MODE_COLOR_BURN# SVG_FEBLEND_MODE_COLOR_DODGE# SVG_FEBLEND_MODE_DARKEN# SVG_FEBLEND_MODE_DIFFERENCE#
SVG_FEBLEND_MODE_EXCLUSION# SVG_FEBLEND_MODE_HARD_LIGHT# SVG_FEBLEND_MODE_HUE# SVG_FEBLEND_MODE_LIGHTEN# SVG_FEBLEND_MODE_LUMINOSITY#
SVG_FEBLEND_MODE_MULTIPLY# SVG_FEBLEND_MODE_NORMAL# SVG_FEBLEND_MODE_OVERLAY# SVG_FEBLEND_MODE_SATURATION# SVG_FEBLEND_MODE_SCREEN#
SVG_FEBLEND_MODE_SOFT_LIGHT# SVG_FEBLEND_MODE_UNKNOWN# height in1 in2 mode result width x y`],
  SVGFEColorMatrixElement: ["SVGElement", `
SVG_FECOLORMATRIX_TYPE_HUEROTATE# SVG_FECOLORMATRIX_TYPE_LUMINANCETOALPHA# SVG_FECOLORMATRIX_TYPE_MATRIX# SVG_FECOLORMATRIX_TYPE_SATURATE#
SVG_FECOLORMATRIX_TYPE_UNKNOWN# height in1 result type values width x y`],
  SVGFEComponentTransferElement: ["SVGElement", `
height in1 result width x y`],
  SVGFECompositeElement: ["SVGElement", `
SVG_FECOMPOSITE_OPERATOR_ARITHMETIC# SVG_FECOMPOSITE_OPERATOR_ATOP# SVG_FECOMPOSITE_OPERATOR_IN# SVG_FECOMPOSITE_OPERATOR_OUT#
SVG_FECOMPOSITE_OPERATOR_OVER# SVG_FECOMPOSITE_OPERATOR_UNKNOWN# SVG_FECOMPOSITE_OPERATOR_XOR# height in1 in2 k1 k2 k3 k4 operator result width x y`],
  SVGFEConvolveMatrixElement: ["SVGElement", `
SVG_EDGEMODE_DUPLICATE# SVG_EDGEMODE_NONE# SVG_EDGEMODE_UNKNOWN# SVG_EDGEMODE_WRAP# bias divisor edgeMode height in1 kernelMatrix kernelUnitLengthX
kernelUnitLengthY orderX orderY preserveAlpha result targetX targetY width x y`],
  SVGFEDiffuseLightingElement: ["SVGElement", `
diffuseConstant height in1 kernelUnitLengthX kernelUnitLengthY result surfaceScale width x y`],
  SVGFEDisplacementMapElement: ["SVGElement", `
SVG_CHANNEL_A# SVG_CHANNEL_B# SVG_CHANNEL_G# SVG_CHANNEL_R# SVG_CHANNEL_UNKNOWN# height in1 in2 result scale width x xChannelSelector y
yChannelSelector`],
  SVGFEDistantLightElement: ["SVGElement", `
azimuth elevation`],
  SVGFEDropShadowElement: ["SVGElement", `
dx dy height in1 result setStdDeviation() stdDeviationX stdDeviationY width x y`],
  SVGFEFloodElement: ["SVGElement", `
height result width x y`],
  SVGFEFuncAElement: ["SVGComponentTransferFunctionElement", `
`],
  SVGFEFuncBElement: ["SVGComponentTransferFunctionElement", `
`],
  SVGFEFuncGElement: ["SVGComponentTransferFunctionElement", `
`],
  SVGFEFuncRElement: ["SVGComponentTransferFunctionElement", `
`],
  SVGFEGaussianBlurElement: ["SVGElement", `
height in1 result setStdDeviation() stdDeviationX stdDeviationY width x y`],
  SVGFEImageElement: ["SVGElement", `
height href preserveAspectRatio result width x y`],
  SVGFEMergeElement: ["SVGElement", `
height result width x y`],
  SVGFEMergeNodeElement: ["SVGElement", `
in1`],
  SVGFEMorphologyElement: ["SVGElement", `
SVG_MORPHOLOGY_OPERATOR_DILATE# SVG_MORPHOLOGY_OPERATOR_ERODE# SVG_MORPHOLOGY_OPERATOR_UNKNOWN# height in1 operator radiusX radiusY result width x y`],
  SVGFEOffsetElement: ["SVGElement", `
dx dy height in1 result width x y`],
  SVGFEPointLightElement: ["SVGElement", `
x y z`],
  SVGFESpecularLightingElement: ["SVGElement", `
height in1 kernelUnitLengthX kernelUnitLengthY result specularConstant specularExponent surfaceScale width x y`],
  SVGFESpotLightElement: ["SVGElement", `
limitingConeAngle pointsAtX pointsAtY pointsAtZ specularExponent x y z`],
  SVGFETileElement: ["SVGElement", `
height in1 result width x y`],
  SVGFETurbulenceElement: ["SVGElement", `
SVG_STITCHTYPE_NOSTITCH# SVG_STITCHTYPE_STITCH# SVG_STITCHTYPE_UNKNOWN# SVG_TURBULENCE_TYPE_FRACTALNOISE# SVG_TURBULENCE_TYPE_TURBULENCE#
SVG_TURBULENCE_TYPE_UNKNOWN# baseFrequencyX baseFrequencyY height numOctaves result seed stitchTiles type width x y`],
  SVGFilterElement: ["SVGElement", `
filterUnits height href primitiveUnits width x y`],
  SVGForeignObjectElement: ["SVGGraphicsElement", `
height width x y`],
  SVGGElement: ["SVGGraphicsElement", `
`],
  SVGGeometryElement: ["SVGGraphicsElement", `
getPointAtLength() getTotalLength() isPointInFill() isPointInStroke() pathLength`],
  SVGGradientElement: ["SVGElement", `
SVG_SPREADMETHOD_PAD# SVG_SPREADMETHOD_REFLECT# SVG_SPREADMETHOD_REPEAT# SVG_SPREADMETHOD_UNKNOWN# gradientTransform gradientUnits href spreadMethod`],
  SVGGraphicsElement: ["SVGElement", `
farthestViewportElement getBBox() getCTM() getScreenCTM() nearestViewportElement requiredExtensions systemLanguage transform`],
  SVGImageElement: ["SVGGraphicsElement", `
crossOrigin= decode() decoding= height href preserveAspectRatio width x y`],
  SVGLineElement: ["SVGGeometryElement", `
x1 x2 y1 y2`],
  SVGLinearGradientElement: ["SVGGradientElement", `
x1 x2 y1 y2`],
  SVGMPathElement: ["SVGElement", `
href`],
  SVGMarkerElement: ["SVGElement", `
SVG_MARKERUNITS_STROKEWIDTH# SVG_MARKERUNITS_UNKNOWN# SVG_MARKERUNITS_USERSPACEONUSE# SVG_MARKER_ORIENT_ANGLE# SVG_MARKER_ORIENT_AUTO#
SVG_MARKER_ORIENT_UNKNOWN# markerHeight markerUnits markerWidth orientAngle orientType preserveAspectRatio refX refY setOrientToAngle()
setOrientToAuto() viewBox`],
  SVGMaskElement: ["SVGElement", `
height maskContentUnits maskUnits requiredExtensions systemLanguage width x y`],
  SVGMetadataElement: ["SVGElement", `
`],
  SVGPathElement: ["SVGGeometryElement", `
`],
  SVGPatternElement: ["SVGElement", `
height href patternContentUnits patternTransform patternUnits preserveAspectRatio requiredExtensions systemLanguage viewBox width x y`],
  SVGPolygonElement: ["SVGGeometryElement", `
animatedPoints points`],
  SVGPolylineElement: ["SVGGeometryElement", `
animatedPoints points`],
  SVGRadialGradientElement: ["SVGGradientElement", `
cx cy fr fx fy r`],
  SVGRectElement: ["SVGGeometryElement", `
height rx ry width x y`],
  SVGSVGElement: ["SVGGraphicsElement", `
SVG_ZOOMANDPAN_DISABLE# SVG_ZOOMANDPAN_MAGNIFY# SVG_ZOOMANDPAN_UNKNOWN# animationsPaused() checkEnclosure() checkIntersection() createSVGAngle()
createSVGLength() createSVGMatrix() createSVGNumber() createSVGPoint() createSVGRect() createSVGTransform() createSVGTransformFromMatrix()
currentScale= currentTranslate deselectAll() forceRedraw() getCurrentTime() getElementById() getEnclosureList() getIntersectionList() height
pauseAnimations() preserveAspectRatio setCurrentTime() suspendRedraw() unpauseAnimations() unsuspendRedraw() unsuspendRedrawAll() viewBox width x y
zoomAndPan=`],
  SVGScriptElement: ["SVGElement", `
async= href type=`],
  SVGSetElement: ["SVGAnimationElement", `
`],
  SVGStopElement: ["SVGElement", `
offset`],
  SVGStyleElement: ["SVGElement", `
disabled= media= sheet title= type=`],
  SVGSwitchElement: ["SVGGraphicsElement", `
`],
  SVGSymbolElement: ["SVGGraphicsElement", `
preserveAspectRatio viewBox`],
  SVGTSpanElement: ["SVGTextPositioningElement", `
`],
  SVGTextContentElement: ["SVGGraphicsElement", `
LENGTHADJUST_SPACING# LENGTHADJUST_SPACINGANDGLYPHS# LENGTHADJUST_UNKNOWN# getCharNumAtPosition() getComputedTextLength() getEndPositionOfChar()
getExtentOfChar() getNumberOfChars() getRotationOfChar() getStartPositionOfChar() getSubStringLength() lengthAdjust selectSubString() textLength`],
  SVGTextElement: ["SVGTextPositioningElement", `
`],
  SVGTextPathElement: ["SVGTextContentElement", `
TEXTPATH_METHODTYPE_ALIGN# TEXTPATH_METHODTYPE_STRETCH# TEXTPATH_METHODTYPE_UNKNOWN# TEXTPATH_SIDETYPE_LEFT# TEXTPATH_SIDETYPE_RIGHT#
TEXTPATH_SIDETYPE_UNKNOWN# TEXTPATH_SPACINGTYPE_AUTO# TEXTPATH_SPACINGTYPE_EXACT# TEXTPATH_SPACINGTYPE_UNKNOWN# href method side spacing startOffset`],
  SVGTextPositioningElement: ["SVGTextContentElement", `
dx dy rotate x y`],
  SVGTitleElement: ["SVGElement", `
`],
  SVGUseElement: ["SVGGraphicsElement", `
height href width x y`],
  SVGViewElement: ["SVGElement", `
SVG_ZOOMANDPAN_DISABLE# SVG_ZOOMANDPAN_MAGNIFY# SVG_ZOOMANDPAN_UNKNOWN# preserveAspectRatio viewBox zoomAndPan=`],
  TextTrackCue: ["EventTarget", `
endTime= id= onenter= onexit= pauseOnExit= startTime= track`],
  VTTCue: ["TextTrackCue", `
align= getCueAsHTML() line= position= size= snapToLines= text= vertical=`],
};
