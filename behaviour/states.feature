@UC-MAP-2
Feature: Where each sub-space stands
  Every sub-space says where it stands in a word, never a colour alone. A space that needs the person wins over the
  rest; a turn that ended with the work still open is paused, never done.

  Scenario Outline: A sub-space says where it stands: <word>
    Given Root holds "Login"
    And "Login" <stands>
    When the person is looking at the Map of Root
    Then "Login" says "<word>"

    Examples:
      | stands                                 | word           |
      | needs the person: "Which provider?"    | Needs you      |
      | was left stalled                       | Stalled        |
      | is working                             | Working        |
      | was left paused                        | Paused         |
      | is ready                               | Ready to start |
      | is done                                | Done           |

  Scenario: A sub-space that waits for one not done says Blocked, and what for
    Given Root holds "Design, Build"
    And "Build" waits for "Design"
    And "Design" is working
    And "Build" is ready
    When the person is looking at the Map of Root
    Then "Build" says "Blocked"
    And the lock on "Build" says "Blocked: waits for Design"
