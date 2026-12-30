package com.ridehailing.ratingservice.exception;

import com.ridehailing.contract.ApiResponse;
import com.ridehailing.contract.CommonCode;
import com.ridehailing.contract.RatingCode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(RatingAccessForbiddenException.class)
    public ResponseEntity<ApiResponse<Void>> handleForbidden(RatingAccessForbiddenException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(ApiResponse.failure(RatingCode.NOT_A_PARTICIPANT, ex.getMessage()));
    }

    @ExceptionHandler(RatingStateConflictException.class)
    public ResponseEntity<ApiResponse<Void>> handleConflict(RatingStateConflictException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(ApiResponse.failure(RatingCode.RATING_STATE_INVALID, ex.getMessage()));
    }

    @ExceptionHandler(RatingUpstreamUnavailableException.class)
    public ResponseEntity<ApiResponse<Void>> handleUnavailable(RatingUpstreamUnavailableException ex) {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(ApiResponse.failure(CommonCode.SERVICE_UNAVAILABLE, ex.getMessage()));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Void>> handleGeneric(Exception ex) {
        if (ex instanceof org.springframework.web.ErrorResponse errorResponse) {
            return ResponseEntity.status(errorResponse.getStatusCode())
                    .body(ApiResponse.failure(CommonCode.REQUEST_REJECTED, ex.getMessage()));
        }
        log.error("Unexpected exception: ", ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(ApiResponse.failure(CommonCode.SERVER_ERROR, "Internal server error"));
    }
}
