@UC-MAP-4
Feature: What a sub-space shows of itself
  A node shows its name, its space's summary, the kehikko it works in, how its own sub-spaces stand, and what its
  space holds in the trackers: each issue and change with its state, CI and review.

  Scenario: A node says what its space provides, where it works, how far along it is and what it holds
    Given Root holds "Build"
    And "Build" holds "API, UI"
    And "API" is done
    And the summary of "Build" is "The API and its pages"
    And "Build" works in the kehikko "Development"
    And "Build" holds the open pull request #41 "API: first endpoints" whose CI failed
    And "Build" holds the closed issue #9 "Pick the stack"
    When the person is looking at the Map of Root
    Then "Build" shows the summary "The API and its pages"
    And "Build" says where it works "Its kehikko: Development."
    And "Build" says of its sub-spaces "1 of 2 done"
    And "Build" says it holds "Holds Pull request #41, open, CI failed; Issue #9, closed."
