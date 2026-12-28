import { gql } from "@apollo/client";

export const CREATE_STRIPE_CHECKOUT = gql`
  mutation CreateStripeCheckout(
    $courseId: Int!
    $enrollmentId: Int!
    $locale: String
  ) {
    createStripeCheckout(
      courseId: $courseId
      enrollmentId: $enrollmentId
      locale: $locale
    ) {
      success
      checkoutUrl
      sessionId
      error
      messageKey
    }
  }
`;

export const CREATE_STRIPE_BASE_PRICE = gql`
  mutation CreateStripeBasePrice(
    $courseId: Int!
    $basePrice: Int!
    $currency: String
    $courseTitle: String
  ) {
    createStripeBasePrice(
      courseId: $courseId
      basePrice: $basePrice
      currency: $currency
      courseTitle: $courseTitle
    ) {
      success
      messageKey
      stripeProductId
      stripePriceId
      productName
      priceAmount
      currency
      error
    }
  }
`;
