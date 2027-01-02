/* tslint:disable */
/* eslint-disable */
// @generated
// This file was automatically generated and should not be edited.

// ====================================================
// GraphQL mutation operation: UpdateProgramAllowedReturnOrigins
// ====================================================

export interface UpdateProgramAllowedReturnOrigins_update_Program_by_pk {
  __typename: "Program";
  id: number;
  /**
   * Origins (e.g. https: // example.org) a buyer may be sent back to after a Ticket checkout.
   */
  allowedReturnOrigins: string[];
}

export interface UpdateProgramAllowedReturnOrigins {
  /**
   * update single row of the table: "Program"
   */
  update_Program_by_pk: UpdateProgramAllowedReturnOrigins_update_Program_by_pk | null;
}

export interface UpdateProgramAllowedReturnOriginsVariables {
  id: number;
  tags: string[];
}
