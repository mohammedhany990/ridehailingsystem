package com.ridehailing.locationservice.exception;

import com.ridehailing.contract.ApiError;
import com.ridehailing.contract.ApiResponse;
import com.ridehailing.contract.CommonCode;
import com.ridehailing.contract.LocationCode;
import jakarta.validation.ConstraintViolationException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.stream.Collectors;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(BaseException.class)
    public ResponseEntity<ApiResponse<Object>> handleBaseException(BaseException ex) {

        log.warn("Handled exception [{}]: {}", ex.getClass().getSimpleName(), ex.getMessage());

        return ResponseEntity.status(ex.getStatus()).body(ApiResponse.failure(ex.getCode(), ex.getMessage()));
    }


    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ApiResponse<Object>> handleBadArg(IllegalArgumentException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(ApiResponse.failure(LocationCode.REQUEST_INVALID, ex.getMessage()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiResponse<Object>> handleValidationExceptions(MethodArgumentNotValidException ex) {

        java.util.List<ApiError> errors = ex.getBindingResult()
                .getFieldErrors()
                .stream()
                .map(err -> new ApiError(CommonCode.VALIDATION_FAILED.value(), err.getDefaultMessage(), err.getField()))
                .toList();

        String errorMessage = ex.getBindingResult()
                .getFieldErrors()
                .stream()
                .map(err -> err.getDefaultMessage())
                .findFirst()
                .orElse("Validation error");

        log.warn("Validation error: {}", errorMessage);

        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ApiResponse.failure(CommonCode.VALIDATION_FAILED, errorMessage, errors));
    }
    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ApiResponse<Void>> handleConstraint(ConstraintViolationException ex) {
        java.util.List<ApiError> errors = ex.getConstraintViolations()
                .stream()
                .map(v -> new ApiError(CommonCode.VALIDATION_FAILED.value(), v.getMessage(), v.getPropertyPath().toString()))
                .toList();

        return ResponseEntity.badRequest()
                .body(ApiResponse.failure(CommonCode.VALIDATION_FAILED, ex.getMessage(), errors));
    }

    @ExceptionHandler(org.springframework.web.server.ResponseStatusException.class)
    public ResponseEntity<ApiResponse<Object>> handleStatus(org.springframework.web.server.ResponseStatusException ex) {
        return ResponseEntity.status(ex.getStatusCode())
                .body(ApiResponse.failure(CommonCode.REQUEST_REJECTED, ex.getReason()));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Object>> handleGenericException(Exception ex) {
        if (ex instanceof org.springframework.web.ErrorResponse errorResponse) {
            return ResponseEntity.status(errorResponse.getStatusCode())
                    .body(ApiResponse.failure(CommonCode.REQUEST_REJECTED, ex.getMessage()));
        }

        log.error("Unexpected exception: ", ex);

        return buildResponse(HttpStatus.INTERNAL_SERVER_ERROR, CommonCode.SERVER_ERROR, "Internal server error");
    }
    private ResponseEntity<ApiResponse<Object>> buildResponse(HttpStatus status, com.ridehailing.contract.ApiCode code, String message) {

        return ResponseEntity.status(status).body(ApiResponse.failure(code, message));
    }
}
