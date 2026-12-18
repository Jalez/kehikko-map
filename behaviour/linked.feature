@UC-MAP-6
Feature: A space shown here from where it lives
  A space can be listed under another parent besides its home. Shown there, it is marked as linked, says where it
  lives, and its mark takes the person to its home.

  Scenario: A linked space says where it lives and takes the person there
    Given Root holds "Design, Build"
    And "Build" holds "API"
    And "Design" holds "Tokens"
    And "Tokens" is also listed under "Build"
    When the person is looking at the Map of "Build"
    Then the Map shows "API, Tokens"
    And "Tokens" is marked "Linked from Design. It lives there; it’s shown here because it’s related."
    When the person presses the link mark on "Tokens"
    Then the kehikko goes to "Design"
