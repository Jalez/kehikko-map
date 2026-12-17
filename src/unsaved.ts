/**
 * What the page says when the host asks whether loading it again would lose anything
 * (`kehikot.unsaved`, protocol 2.196.0), before it updates this module by itself: yes while a section's
 * name is being typed (`SectionNameInput`). A space's summary is typed in the node's menu, which is a
 * dialog, and the protocol's client answers "yes" for an open one before it asks this. A field added
 * anywhere else is answered here.
 */
export const onUnsaved = (): boolean => document.querySelector('[data-map-section-input]') !== null
