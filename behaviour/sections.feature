@UC-MAP-13
Feature: Sections
  A space's sub-spaces can be grouped in sections, one column each; the sub-spaces in none come first. Each edit is
  the person's press, and the sections are Kehikot's, kept with the tree.

  Scenario: The person makes sections, fills them, renames, moves and removes one
    Given Root holds "Design, Build, Ship"
    When the person is looking at the Map of Root
    And the person adds the section "Make"
    And the person adds the section "Release"
    And the person puts "Build" in the section "Make"
    And the person puts "Ship" in the section "Release"
    Then the columns are "Not in a section: Design | Make: Build | Release: Ship"
    When the person renames the section "Release" to "Ship it"
    And the person moves the section "Ship it" first
    Then the columns are "Not in a section: Design | Ship it: Ship | Make: Build"
    When the person removes the section "Make"
    Then the columns are "Not in a section: Design, Build | Ship it: Ship"
