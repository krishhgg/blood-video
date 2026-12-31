// Every style that HeadlessChrome/161.0.8219.4 has a name for. Written by test/fixtures/refs/record.mjs, not by hand.
// Each | begins a group that belongs together: setting one gives others in it a value too, or one name sets them all.
export const STYLE_NAMES = `
  -webkit-border-image -webkit-box-align -webkit-box-decoration-break -webkit-box-direction -webkit-box-flex -webkit-box-ordinal-group -webkit-box-orient -webkit-box-pack
  -webkit-box-reflect -webkit-font-smoothing -webkit-line-break -webkit-line-clamp -webkit-locale -webkit-perspective-origin-x -webkit-perspective-origin-y -webkit-rtl-ordering
  -webkit-ruby-position -webkit-tap-highlight-color -webkit-text-combine -webkit-text-decorations-in-effect -webkit-text-fill-color -webkit-text-orientation
  -webkit-text-security -webkit-transform-origin-x -webkit-transform-origin-y -webkit-transform-origin-z -webkit-user-drag -webkit-user-modify -webkit-writing-mode accent-color
  additive-symbols alignment-baseline all anchor-name anchor-scope animation-composition animation-trigger ascent-override aspect-ratio backdrop-filter background-blend-mode
  base-palette baseline-shift baseline-source border-collapse border-shape box-decoration-break buffered-rendering caption-side caret-animation caret-color caret-shape clear
  clip clip-rule color color-interpolation color-interpolation-filters color-rendering color-scheme column-fill contain contain-intrinsic-block-size
  contain-intrinsic-inline-size content content-visibility counter-increment counter-reset counter-set cursor cx cy d descent-override direction display dominant-baseline
  dynamic-range-limit empty-cells fallback field-sizing fill fill-opacity fill-rule flex-line-count float flood-color flood-opacity font-display font-palette forced-color-adjust
  frame-sizing height hyphenate-limit-chars hyphens image-orientation image-rendering inherits initial-letter initial-value interactivity interpolate-size isolation
  letter-spacing lighting-color line-break line-gap-override margin-trim mask-type math-depth math-shift math-style max-height max-width min-height min-width mix-blend-mode
  navigation negative object-fit object-position object-view-box orphans outline-offset overflow-anchor overflow-block overflow-clip-margin overflow-inline overlay
  override-colors overscroll-behavior-block overscroll-behavior-inline pad page page-margin-safety page-orientation paint-order pointer-events position position-anchor
  position-area position-visibility prefix quotes r range reading-flow reading-order resize result rotate ruby-align ruby-overhang ruby-position rule-overlap rx ry scale
  scroll-axis-lock scroll-behavior scroll-initial-target scroll-marker-group scroll-snap-align scroll-snap-stop scroll-snap-type scroll-target-group scrollbar-color
  scrollbar-gutter scrollbar-width shape-rendering size size-adjust speak speak-as src stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap
  stroke-linejoin stroke-miterlimit stroke-opacity stroke-width suffix symbols syntax system tab-size table-layout text-align text-align-last text-anchor text-autospace
  text-combine-upright text-decoration-inset text-decoration-skip-ink text-fit text-indent text-justify text-orientation text-overflow text-rendering text-shadow
  text-spacing-trim text-transform text-underline-offset text-underline-position timeline-scope touch-action transform-box translate trigger-scope types unicode-bidi
  unicode-range vector-effect vertical-align view-transition-class view-transition-group view-transition-name view-transition-scope visibility widows width will-change
  window-drag word-break word-spacing writing-mode x y z-index zoom | -webkit-align-content -webkit-justify-content align-content justify-content place-content |
  -webkit-align-items align-items justify-items place-items | -webkit-align-self align-self justify-self place-self | -webkit-animation -webkit-animation-delay
  -webkit-animation-direction -webkit-animation-duration -webkit-animation-fill-mode -webkit-animation-iteration-count -webkit-animation-name -webkit-animation-play-state
  -webkit-animation-timing-function animation animation-delay animation-direction animation-duration animation-fill-mode animation-iteration-count animation-name
  animation-play-state animation-range animation-range-end animation-range-start animation-timeline animation-timing-function | -webkit-app-region app-region |
  -webkit-appearance appearance | -webkit-backface-visibility backface-visibility | -webkit-background-clip -webkit-background-origin -webkit-background-size background
  background-attachment background-clip background-color background-image background-origin background-position background-position-x background-position-y background-repeat
  background-size | -webkit-border-after -webkit-border-after-color -webkit-border-after-style -webkit-border-after-width -webkit-border-before -webkit-border-before-color
  -webkit-border-before-style -webkit-border-before-width border-block border-block-color border-block-end border-block-end-color border-block-end-style border-block-end-width
  border-block-start border-block-start-color border-block-start-style border-block-start-width border-block-style border-block-width | -webkit-border-bottom-left-radius
  -webkit-border-bottom-right-radius -webkit-border-radius -webkit-border-top-left-radius -webkit-border-top-right-radius border-bottom-left-radius border-bottom-right-radius
  border-radius border-top-left-radius border-top-right-radius corner corner-bottom corner-bottom-left corner-bottom-left-shape corner-bottom-right corner-bottom-right-shape
  corner-bottom-shape corner-left corner-left-shape corner-right corner-right-shape corner-shape corner-top corner-top-left corner-top-left-shape corner-top-right
  corner-top-right-shape corner-top-shape | -webkit-border-end -webkit-border-end-color -webkit-border-end-style -webkit-border-end-width -webkit-border-start
  -webkit-border-start-color -webkit-border-start-style -webkit-border-start-width border-inline border-inline-color border-inline-end border-inline-end-color
  border-inline-end-style border-inline-end-width border-inline-start border-inline-start-color border-inline-start-style border-inline-start-width border-inline-style
  border-inline-width | -webkit-border-horizontal-spacing -webkit-border-vertical-spacing border-spacing | -webkit-box-shadow box-shadow | -webkit-box-sizing box-sizing |
  -webkit-clip-path clip-path | -webkit-column-break-after break-after page-break-after | -webkit-column-break-before break-before page-break-before |
  -webkit-column-break-inside break-inside page-break-inside | -webkit-column-count -webkit-column-width -webkit-columns column-count column-height column-width column-wrap
  columns | -webkit-column-gap column-gap gap grid-column-gap grid-gap grid-row-gap row-gap | -webkit-column-rule -webkit-column-rule-color -webkit-column-rule-style
  -webkit-column-rule-width column-rule column-rule-color column-rule-style column-rule-width row-rule row-rule-color row-rule-style row-rule-width rule rule-color rule-style
  rule-width | -webkit-column-span column-span | -webkit-filter filter | -webkit-flex -webkit-flex-basis -webkit-flex-grow -webkit-flex-shrink flex flex-basis flex-grow
  flex-shrink | -webkit-flex-direction -webkit-flex-flow -webkit-flex-wrap flex-direction flex-flow flex-wrap | -webkit-font-feature-settings font font-family
  font-feature-settings font-kerning font-language-override font-optical-sizing font-size font-size-adjust font-stretch font-style font-variant font-variant-alternates
  font-variant-caps font-variant-east-asian font-variant-emoji font-variant-ligatures font-variant-numeric font-variant-position font-variation-settings font-weight line-height
  | -webkit-hyphenate-character hyphenate-character | -webkit-logical-height block-size | -webkit-logical-width inline-size | -webkit-margin-after -webkit-margin-before
  margin-block margin-block-end margin-block-start | -webkit-margin-end -webkit-margin-start margin-inline margin-inline-end margin-inline-start | -webkit-mask -webkit-mask-clip
  -webkit-mask-composite -webkit-mask-image -webkit-mask-origin -webkit-mask-position -webkit-mask-position-x -webkit-mask-position-y -webkit-mask-repeat -webkit-mask-size mask
  mask-clip mask-composite mask-image mask-mode mask-origin mask-position mask-repeat mask-size | -webkit-mask-box-image -webkit-mask-box-image-outset
  -webkit-mask-box-image-repeat -webkit-mask-box-image-slice -webkit-mask-box-image-source -webkit-mask-box-image-width | -webkit-max-logical-height max-block-size |
  -webkit-max-logical-width max-inline-size | -webkit-min-logical-height min-block-size | -webkit-min-logical-width min-inline-size | -webkit-opacity opacity | -webkit-order
  order | -webkit-padding-after -webkit-padding-before padding-block padding-block-end padding-block-start | -webkit-padding-end -webkit-padding-start padding-inline
  padding-inline-end padding-inline-start | -webkit-perspective perspective | -webkit-perspective-origin perspective-origin | -webkit-print-color-adjust print-color-adjust |
  -webkit-shape-image-threshold shape-image-threshold | -webkit-shape-margin shape-margin | -webkit-shape-outside shape-outside | -webkit-text-emphasis
  -webkit-text-emphasis-color -webkit-text-emphasis-style text-emphasis text-emphasis-color text-emphasis-style | -webkit-text-emphasis-position text-emphasis-position |
  -webkit-text-size-adjust text-size-adjust | -webkit-text-stroke -webkit-text-stroke-color -webkit-text-stroke-width | -webkit-transform transform | -webkit-transform-origin
  transform-origin | -webkit-transform-style transform-style | -webkit-transition -webkit-transition-delay -webkit-transition-duration -webkit-transition-property
  -webkit-transition-timing-function transition transition-behavior transition-delay transition-duration transition-property transition-timing-function | -webkit-user-select
  user-select | border border-bottom border-bottom-color border-bottom-style border-bottom-width border-color border-image border-image-outset border-image-repeat
  border-image-slice border-image-source border-image-width border-left border-left-color border-left-style border-left-width border-right border-right-color border-right-style
  border-right-width border-style border-top border-top-color border-top-style border-top-width border-width | border-end-end-radius border-end-start-radius
  border-start-end-radius border-start-start-radius corner-block-end corner-block-end-shape corner-block-start corner-block-start-shape corner-end-end corner-end-end-shape
  corner-end-start corner-end-start-shape corner-inline-end corner-inline-end-shape corner-inline-start corner-inline-start-shape corner-start-end corner-start-end-shape
  corner-start-start corner-start-start-shape | bottom inset left right top | column-rule-break row-rule-break rule-break | column-rule-inset column-rule-inset-cap
  column-rule-inset-cap-end column-rule-inset-cap-start column-rule-inset-end column-rule-inset-junction column-rule-inset-junction-end column-rule-inset-junction-start
  column-rule-inset-start row-rule-inset row-rule-inset-cap row-rule-inset-cap-end row-rule-inset-cap-start row-rule-inset-end row-rule-inset-junction
  row-rule-inset-junction-end row-rule-inset-junction-start row-rule-inset-start rule-inset rule-inset-cap rule-inset-end rule-inset-junction rule-inset-start |
  column-rule-visibility-items row-rule-visibility-items rule-visibility-items | contain-intrinsic-height contain-intrinsic-size contain-intrinsic-width | container
  container-name container-type | font-synthesis font-synthesis-small-caps font-synthesis-style font-synthesis-weight | grid grid-auto-columns grid-auto-flow grid-auto-rows
  grid-template grid-template-areas grid-template-columns grid-template-rows | grid-area grid-column grid-column-end grid-column-start grid-row grid-row-end grid-row-start |
  inset-block inset-block-end inset-block-start | inset-inline inset-inline-end inset-inline-start | interest-delay interest-delay-end interest-delay-start | list-style
  list-style-image list-style-position list-style-type | margin margin-bottom margin-left margin-right margin-top | marker marker-end marker-mid marker-start | offset
  offset-anchor offset-distance offset-path offset-position offset-rotate | outline outline-color outline-style outline-width | overflow overflow-x overflow-y | overflow-wrap
  word-wrap | overscroll-behavior overscroll-behavior-x overscroll-behavior-y | padding padding-bottom padding-left padding-right padding-top | position-try
  position-try-fallbacks position-try-order | scroll-margin scroll-margin-bottom scroll-margin-left scroll-margin-right scroll-margin-top | scroll-margin-block
  scroll-margin-block-end scroll-margin-block-start | scroll-margin-inline scroll-margin-inline-end scroll-margin-inline-start | scroll-padding scroll-padding-bottom
  scroll-padding-left scroll-padding-right scroll-padding-top | scroll-padding-block scroll-padding-block-end scroll-padding-block-start | scroll-padding-inline
  scroll-padding-inline-end scroll-padding-inline-start | scroll-timeline scroll-timeline-axis scroll-timeline-name | text-box text-box-edge text-box-trim | text-decoration
  text-decoration-color text-decoration-line text-decoration-style text-decoration-thickness | text-wrap text-wrap-mode text-wrap-style white-space white-space-collapse |
  timeline-trigger timeline-trigger-activation-range timeline-trigger-activation-range-end timeline-trigger-activation-range-start timeline-trigger-active-range
  timeline-trigger-active-range-end timeline-trigger-active-range-start timeline-trigger-name timeline-trigger-source | view-timeline view-timeline-axis view-timeline-inset
  view-timeline-name
`;
